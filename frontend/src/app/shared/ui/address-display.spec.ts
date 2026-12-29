import { Clipboard } from '@angular/cdk/clipboard';
import { fireEvent, render, screen } from '@testing-library/angular';
import globalCss from '../../../styles.css' with { loader: 'text' };
import { expectNoAxeViolations } from '../../../testing/axe';
import { AddressDisplay } from './address-display';
import * as stories from './address-display.stories';

const VALUE = '0x52908400098527886E0F7030069857D2E4169EE7';
const OTHER_VALUE = '0x8617E340B3D01FA5F11F306F4090FD50E238070D';
const EXPLORER_URL = 'https://etherscan.io/tx/0x5290';
const LABEL = 'Dirección de depósito';

describe('AddressDisplay', () => {
  async function setup(
    inputs: { value?: string; truncate?: boolean; explorerUrl?: string; navigable?: boolean } = {},
    copySucceeds = true,
  ) {
    const copy = vi.fn((text: string) => text !== '' && copySucceeds);
    const view = await render(AddressDisplay, {
      inputs: { value: VALUE, label: LABEL, ...inputs },
      providers: [{ provide: Clipboard, useValue: { copy } }],
    });
    const button = screen.getByRole('button', { name: `Copiar: ${LABEL}` });
    return { ...view, copy, button };
  }

  const liveRegion = () => document.querySelector('[aria-live="polite"]');

  afterEach(() => vi.useRealTimers());

  it('shows the full value by default', async () => {
    await setup();

    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(screen.getByText(VALUE).closest('.sr-only, [aria-hidden]')).toBeNull();
  });

  it('a truncated value still copies in full and keeps its full accessible text', async () => {
    const { button, copy } = await setup({ truncate: true });

    expect(screen.getByText('0x5290…9EE7').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText(VALUE).className).toBe('sr-only');

    fireEvent.click(button);
    expect(copy).toHaveBeenCalledExactlyOnceWith(VALUE);
  });

  it('does not truncate a value that is already short', async () => {
    await setup({ value: '0x52908400', truncate: true });

    expect(screen.getByText('0x52908400').getAttribute('aria-hidden')).toBeNull();
  });

  it('[7.9] links to the explorer when explorerUrl exists', async () => {
    await setup({ explorerUrl: EXPLORER_URL });

    const link = screen.getByRole('link', { name: /explorador/ });
    expect(link.getAttribute('href')).toBe(EXPLORER_URL);
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('[7.9] shows no link without explorerUrl', async () => {
    await setup();

    expect(screen.queryByRole('link')).toBeNull();
  });

  it('[5.12] a navigable value is a link to itself that opens another tab', async () => {
    const url = 'http://localhost:4200/pay/test-link';
    const { container, button, copy } = await setup({ value: url, navigable: true });

    const link = screen.getByRole('link', { name: `${url} (abre otra pestaña)` });
    expect(link.getAttribute('href')).toBe(url);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    await expectNoAxeViolations(container);

    fireEvent.click(button);
    expect(copy).toHaveBeenCalledExactlyOnceWith(url);
  });

  it('[5.12] a navigable value never runs code', async () => {
    await setup({ value: 'javascript:alert(1)', navigable: true });

    expect(screen.getByRole('link').getAttribute('href')).toMatch(/^unsafe:/);
  });

  it('[11.5] confirms the copy visibly and through a live region', async () => {
    const { button, copy } = await setup();
    expect(screen.queryByText('Copiado')).toBeNull();

    fireEvent.click(button);

    expect(copy).toHaveBeenCalledExactlyOnceWith(VALUE);
    expect(await screen.findByText('Copiado')).toBeTruthy();
    await vi.waitFor(() => expect(liveRegion()?.textContent).toBe(`Copiado: ${LABEL}`));
  });

  // jsdom does not apply the global styles. LiveAnnouncer sets the class but does not load its CSS.
  it('[11.5] the live region is hidden from view by the styles of the CDK', async () => {
    const { button } = await setup();
    fireEvent.click(button);

    await vi.waitFor(() => expect(liveRegion()?.classList).toContain('cdk-visually-hidden'));
    expect(globalCss).toContain("@import '@angular/cdk/a11y-prebuilt.css';");
  });

  it('[11.5] removes the visible confirmation after a few seconds', async () => {
    const { button, fixture } = await setup();
    vi.useFakeTimers();

    fireEvent.click(button);
    fixture.detectChanges();
    expect(screen.queryByText('Copiado')).toBeTruthy();

    vi.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(screen.queryByText('Copiado')).toBeNull();
  });

  it('[11.5] does not present a new value as copied', async () => {
    const { button, fixture } = await setup();
    fireEvent.click(button);
    await screen.findByText('Copiado');

    fixture.componentRef.setInput('value', OTHER_VALUE);
    fixture.detectChanges();

    expect(screen.queryByText('Copiado')).toBeNull();
  });

  it('reports a failed copy instead of confirming it', async () => {
    const { button } = await setup({}, false);

    fireEvent.click(button);

    const message = 'No se pudo copiar. Selecciona el texto y cópialo.';
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText('Copiado')).toBeNull();
    await vi.waitFor(() => expect(liveRegion()?.textContent).toBe(message));
  });

  it('[12.2] has stories for full, truncated, with explorer link and navigable', () => {
    expect(stories.default.component).toBe(AddressDisplay);
    expect(stories.Full.args?.truncate).toBeFalsy();
    expect(stories.Truncated.args?.truncate).toBe(true);
    expect(stories.WithExplorerLink.args?.explorerUrl).toMatch(/^https:/);
    expect(stories.Navigable.args?.navigable).toBe(true);
  });

  it('[11.2] has no axe violations', async () => {
    const { container, button } = await setup({ truncate: true, explorerUrl: EXPLORER_URL });
    fireEvent.click(button);
    await screen.findByText('Copiado');

    await expectNoAxeViolations(container);
  });
});
