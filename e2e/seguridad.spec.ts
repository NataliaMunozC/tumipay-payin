import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

type Screen = 'Órdenes' | 'En revisión' | 'Saldos';

const HEADINGS: Record<Screen, string> = {
  Órdenes: 'Órdenes',
  'En revisión': 'Órdenes en revisión',
  Saldos: 'Saldos',
};

interface Violation {
  directive: string;
  /** Only the origin or a keyword such as `inline`: the full URL may carry the link token. */
  blocked: string;
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** Only shown after the BFF answers. */
const updatedAt = (page: Page) =>
  page.getByRole('status').getByText('Actualizado:').getByRole('time');

/** By CSS: the live region of the state has no role nor name, so only its attribute identifies it. */
const liveState = (page: Page) => page.locator('app-payin-detail-page [aria-live="polite"]');

/** Creates an order with the form, which must be open, and returns its `payin_id`. */
async function createOrder(page: Page): Promise<string> {
  await expect(button(page, 'Crear orden de cobro')).toBeEnabled();
  const field = (label: string) => page.getByLabel(label, { exact: true });
  await field('Identificador de la orden').fill(`e2e-${randomUUID()}`);
  await field('Activo').selectOption('USDC');
  await field('Red').selectOption('POLYGON');
  await field('Monto').fill('1250.50');
  await field('Código de país').selectOption('CO');
  await field('Tipo de documento').selectOption('CC');
  await field('Número de documento').fill('1000000');
  await field('Nombre o razón social').fill('Pagador Demo');
  await field('Correo electrónico').fill('pagador@example.com');
  await button(page, 'Crear orden de cobro').click();

  await expect(page.getByRole('heading', { name: 'Orden creada' })).toBeVisible();
  // By CSS: the label is a paragraph that is not associated with its value.
  const payinId = page
    .locator('app-address-display')
    .filter({ has: page.getByText('ID del pay-in (payin_id)', { exact: true }) })
    .locator('p.font-mono');
  await expect(payinId).toHaveText(/^\s*[0-9a-f-]{36}\s*$/);
  return (await payinId.innerText()).trim();
}

async function goTo(page: Page, screen: Screen) {
  const navigation = page.getByRole('navigation', { name: 'Consola' });
  await navigation.getByRole('link', { name: screen, exact: true }).click();
  await expect(heading(page, HEADINGS[screen])).toBeFocused();
  await expect(updatedAt(page)).toBeVisible();
}

/** Records the violations of every page of the context, also across navigations. */
async function recordViolations(context: BrowserContext): Promise<Violation[]> {
  const violations: Violation[] = [];
  await context.exposeFunction('reportViolation', (violation: Violation) => {
    violations.push(violation);
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
      const blocked = URL.canParse(blockedURI) ? new URL(blockedURI).origin : blockedURI;
      const { reportViolation } = window as unknown as {
        reportViolation: (violation: { directive: string; blocked: string }) => void;
      };
      reportViolation({ directive: violatedDirective, blocked });
    });
  });
  return violations;
}

function parsePolicy(header: string): Map<string, string[]> {
  const directives = header
    .split(';')
    .map((directive) => directive.trim().split(/\s+/))
    .filter(([name]) => name);
  return new Map(directives.map(([name, ...sources]) => [name.toLowerCase(), sources]));
}

// Test A - The pages are served with the security headers
// Traces to: cierre-calidad 2.1, 2.2
test('[F4 2.1] [F4 2.2] the pages are served with the security headers', async ({ request }) => {
  for (const path of ['/', '/pay/unknown-token']) {
    const response = await request.get(path, { headers: { Accept: 'text/html' } });
    expect(response.status(), path).toBe(200);
    const headers = response.headers();
    const policy = parsePolicy(headers['content-security-policy'] ?? '');

    // Soft, so that one run reports every header that is missing.
    for (const [directive, sources] of [
      ['default-src', ["'self'"]],
      ['object-src', ["'none'"]],
      ['base-uri', ["'self'"]],
      ['form-action', ["'self'"]],
      ['frame-ancestors', ["'none'"]],
    ] as const) {
      expect.soft(policy.get(directive), `${directive} of ${path}`).toEqual(sources);
    }
    // Without script-src, the browser applies default-src, which is checked above.
    for (const directive of ['script-src', 'script-src-elem', 'script-src-attr']) {
      const sources = policy.get(directive) ?? [];
      expect.soft(sources, `${directive} of ${path}`).not.toContain("'unsafe-inline'");
      expect.soft(sources, `${directive} of ${path}`).not.toContain("'unsafe-eval'");
    }
    expect.soft(headers['x-content-type-options'], `nosniff of ${path}`).toBe('nosniff');
    expect.soft(headers['referrer-policy'], `referrer of ${path}`).toBe('no-referrer');
  }
});

// Test B - The screens work without violating the policy, which the browser enforces
// Traces to: cierre-calidad 2.1, 2.3
test('[F4 2.1] [F4 2.3] the screens work without violating the policy', async ({
  page,
  context,
  request,
}) => {
  test.setTimeout(90_000);
  const violations = await recordViolations(context);
  const expectNoViolations = (screen: string) =>
    expect(violations, `violations up to ${screen}`).toEqual([]);

  await page.goto('/login');
  await expect(button(page, 'Entrar como comercio demo')).toBeVisible();
  expectNoViolations('the login');
  await button(page, 'Entrar como comercio demo').click();
  await expect(page).toHaveURL('/payins/new');
  const payinId = await createOrder(page);
  expectNoViolations('the new order');

  // Opened with its link, so that no message of this test includes the token. On the context,
  // because the page may open its channel before the test receives the page.
  const channel = context.waitForEvent('response', (response) =>
    (response.headers()['content-type'] ?? '').startsWith('text/event-stream'),
  );
  const [payment] = await Promise.all([
    context.waitForEvent('page'),
    region(page, 'Orden creada').getByRole('link').click(),
  ]);
  await expect(payment.getByText('Preparando', { exact: true })).toBeVisible();
  expect((await channel).status(), 'the real time channel').toBe(200);
  expectNoViolations('the payment page');

  await goTo(page, 'Órdenes');
  expectNoViolations('the list');
  await page.getByRole('link', { name: payinId, exact: true }).click();
  await expect(heading(page, 'Detalle de la orden')).toBeVisible();
  await expect(liveState(page)).toHaveText('Preparando');
  expectNoViolations('the detail');
  await goTo(page, 'En revisión');
  await expect(page).toHaveURL('/exceptions');
  expectNoViolations('the tray');
  await goTo(page, 'Saldos');
  await expect(page).toHaveURL('/balances');
  expectNoViolations('the balances');

  const simulate = async (type: 'ASSIGN_ADDRESS' | 'DETECT_PAYMENT') => {
    const url = `http://localhost:8080/api/simulator/payins/${payinId}/events`;
    const response = await request.post(url, { data: { type } });
    expect(response.status(), type).toBe(200);
  };
  // A reload would remove this mark.
  await payment.evaluate(() => void Object.assign(window, { sameDocument: true }));
  await simulate('ASSIGN_ADDRESS');
  await expect(payment.getByText('Esperando pago', { exact: true })).toBeVisible();
  await expect(
    payment.getByRole('region', { name: 'Datos para el pago' }).getByRole('img', {
      name: 'Código QR para pagar. Contiene la misma dirección y el mismo monto de esta página.',
      exact: true,
    }),
  ).toBeVisible();
  expectNoViolations('the payment page with the QR code');

  await simulate('DETECT_PAYMENT');
  await expect(payment.getByText('Pago detectado', { exact: true })).toBeVisible();
  expect(await payment.evaluate(() => 'sameDocument' in window), 'not reloaded').toBe(true);
  expectNoViolations('the detected payment');

  // Last, because it violates the policy on purpose: without it, a missing policy would also pass.
  const inlineScriptRan = await payment.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.inlineScriptRan = true';
    document.head.append(script);
    return 'inlineScriptRan' in window;
  });
  expect(inlineScriptRan, 'the policy blocks inline scripts').toBe(false);
  await expect
    .poll(() => violations, { message: 'only the violation made on purpose' })
    .toEqual([{ directive: 'script-src-elem', blocked: 'inline' }]);
});
