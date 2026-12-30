import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const HASH = /^0x[0-9a-fA-F]{64}$/;
const DATE_AND_TIME = /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/;
const OUTDATED = 'No pudimos actualizar. Los datos pueden estar desactualizados.';
const LOAD_FAILED = 'No pudimos cargar los datos.';
/** Decimals used to compare balances: as many as any asset of the catalog shows. */
const SCALE = 18;
/** 1250.50, the amount of every order of this file, with `SCALE` decimals. */
const ORDER_AMOUNT = 125050n * 10n ** BigInt(SCALE - 2);

type Screen = 'Órdenes' | 'En revisión' | 'Saldos';

const HEADINGS: Record<Screen, string> = {
  Órdenes: 'Órdenes',
  'En revisión': 'Órdenes en revisión',
  Saldos: 'Saldos',
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const status = (page: Page) => page.getByRole('status');
const updatedAt = (page: Page) =>
  status(page).getByText('Actualizado:').getByRole('time');
/** The rows with orders, without the one of the headers. */
const orderRows = (page: Page) =>
  region(page, 'Tabla de órdenes')
    .getByRole('row')
    .filter({ has: page.getByRole('cell') });

/** By CSS: the live region of the state has no role nor name, so only its attribute identifies it. */
const liveState = (page: Page) => page.locator('app-payin-detail-page [aria-live="polite"]');

/** By CSS: the label is a paragraph that is not associated with its value. */
const labelledValue = (scope: Page | Locator, page: Page, label: string) =>
  scope
    .locator('app-address-display')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('p.font-mono');

async function logIn(page: Page) {
  await button(page, 'Entrar como comercio demo').click();
  await expect(page).toHaveURL('/payins/new');
}

/** Creates an order with the form, which must be open, and returns what identifies it. */
async function createOrder(page: Page) {
  const clientOrderId = `e2e-${randomUUID()}`;
  await expect(button(page, 'Crear orden de cobro')).toBeEnabled();
  const field = (label: string) => page.getByLabel(label, { exact: true });
  await field('Identificador de la orden').fill(clientOrderId);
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
  const payinIdText = labelledValue(page, page, 'ID del pay-in (payin_id)');
  await expect(payinIdText).toHaveText(/^\s*[0-9a-f-]{36}\s*$/);
  return { clientOrderId, payinId: (await payinIdText.innerText()).trim() };
}

/** Follows the navigation, and checks that it marks the screen and moves the focus to its heading. */
async function goTo(page: Page, screen: Screen) {
  const navigation = page.getByRole('navigation', { name: 'Consola' });
  await navigation.getByRole('link', { name: screen, exact: true }).click();
  await expect(heading(page, HEADINGS[screen])).toBeFocused();
  // By CSS, because no role selects by aria-current. It fails if more than one link has it.
  await expect(navigation.locator('[aria-current="page"]')).toHaveText(screen);
}

/** Searches with the form, and waits until the page shows the response of that search. */
async function searchOrder(page: Page, clientOrderId: string) {
  await page.getByLabel('Buscar', { exact: true }).fill(clientOrderId);
  const response = page.waitForResponse((candidate) => {
    const { pathname, searchParams } = new URL(candidate.url());
    return pathname === '/api/payins' && searchParams.get('q') === clientOrderId;
  });
  await button(page, 'Filtrar').click();
  const { server_time } = await (await response).json();
  await expect(updatedAt(page)).toHaveAttribute('datetime', server_time);
}

/** The balance of USDC in units of `SCALE` decimals. Never with `number`, which loses precision. */
async function usdcBalance(page: Page): Promise<bigint> {
  const text = await page
    .getByRole('definition')
    .filter({ hasText: /USDC\s*$/ })
    .innerText();
  const match = /^([\d,]+)(?:\.(\d+))? USDC$/.exec(text.trim());
  if (!match) throw new Error(`Unexpected balance: ${text}`);
  const [, whole, fraction = ''] = match;
  return BigInt(whole.replaceAll(',', '') + fraction.padEnd(SCALE, '0'));
}

async function expectUsdcBalance(page: Page, expected: bigint) {
  // As text, because the reporters cannot serialize a bigint.
  await expect
    .poll(async () => String(await usdcBalance(page)), { message: 'balance of USDC' })
    .toBe(String(expected));
}

async function expectNoPayerData(page: Page) {
  const body = page.locator('body');
  await expect(body).not.toContainText('Pagador Demo', { ignoreCase: true });
  await expect(body).not.toContainText('pagador@example.com', { ignoreCase: true });
  // As a whole word: the digits can be part of a hash or of a block.
  await expect(body).not.toContainText(/(?<![0-9a-z])1000000(?![0-9a-z])/i);
}

async function expectAccessible(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  // Only ids and counts: the HTML and the selectors of axe could carry the link token.
  const found = violations.map(({ id, nodes }) => `${id} (${nodes.length})`);
  expect(found, `axe on ${screen}`).toEqual([]);

  const extra = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });
  expect(extra, `horizontal overflow on ${screen}`).toBeLessThanOrEqual(0);
}

async function tabTo(page: Page, target: Locator) {
  const isFocused = () => target.evaluate((element) => element === document.activeElement);
  for (let presses = 0; presses < 6; presses++) {
    await page.keyboard.press('Tab');
    if (await isFocused()) break;
  }
  await expect(target).toBeFocused();
}

async function expectVisibleFocus(target: Locator) {
  await expect(target).toBeFocused();
  const visible = await target.evaluate((element) => {
    const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(element);
    return (outlineStyle !== 'none' && parseFloat(outlineWidth) > 0) || boxShadow !== 'none';
  });
  expect(visible, 'visible focus indicator').toBe(true);
}

/** Leaves a mark in the document. A reload would remove it. */
const markDocument = (page: Page) =>
  page.evaluate(() => void Object.assign(window, { sameDocument: true }));

async function expectNotReloaded(page: Page) {
  const same = await page.evaluate(() => 'sameDocument' in window);
  expect(same, 'the page was not reloaded').toBe(true);
}

function startSimulator(payinId: string, delay: number) {
  const args = ['scripts/simulate-payin.mjs', payinId, '--delay', String(delay)];
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'] });
  const exitCode = new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
  // If the test fails before awaiting it, this avoids an unhandled rejection.
  exitCode.catch(() => undefined);
  return { exitCode, stop: () => child.kill() };
}

test.beforeEach(() => {
  test.setTimeout(90_000);
});

// Case 1 - Find an order, follow it live and see its balance (happy path)
// Traces to: 1.1, 1.8, 2.1, 2.6, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.6, 6.1, 7.1, 7.3, 7.4, 8.6, 8.7, 8.8
test('[1.1] [1.8] [2.1] [2.6] [3.2] [3.3] [4.1] [4.2] [4.3] [4.4] [4.6] [6.1] [7.1] [7.3] [7.4] [8.6] [8.7] [8.8] finds an order, follows it live and sees its balance', async ({
  page,
}, testInfo) => {
  await page.goto('/payins');
  await expect(page).toHaveURL('/login');
  await logIn(page);
  const { clientOrderId, payinId } = await createOrder(page);

  await goTo(page, 'Saldos');
  await expect(updatedAt(page)).toHaveText(DATE_AND_TIME);
  const balanceBefore = await usdcBalance(page);
  await expectAccessible(page, 'the balances');

  await goTo(page, 'Órdenes');
  await searchOrder(page, clientOrderId);
  await expect(page).toHaveURL(`/payins?q=${clientOrderId}`);
  await page.reload();
  await expect(page).toHaveURL(`/payins?q=${clientOrderId}`);
  await expect(page.getByLabel('Buscar', { exact: true })).toHaveValue(clientOrderId);

  await expect(orderRows(page)).toHaveCount(1);
  const row = orderRows(page);
  const orderLink = row.getByRole('link', { name: payinId, exact: true });
  await expect(orderLink).toBeVisible();
  for (const name of [clientOrderId, '1,250.50 USDC', 'POLYGON', 'Preparando', '0 de 5']) {
    await expect(row.getByRole('cell', { name, exact: true })).toBeVisible();
  }
  await expect(updatedAt(page)).toBeVisible();
  await expect(updatedAt(page)).toHaveText(DATE_AND_TIME);
  await expectAccessible(page, 'the filtered list');

  const table = region(page, 'Tabla de órdenes');
  await button(page, 'Limpiar filtros').focus();
  await tabTo(page, table);
  if (testInfo.project.name === 'mobile-320') {
    const scrollLeft = () => table.evaluate((element) => element.scrollLeft);
    const before = await scrollLeft();
    await page.keyboard.press('ArrowRight');
    await expect.poll(scrollLeft, { message: 'scroll of the table' }).toBeGreaterThan(before);
  }

  await orderLink.click();
  await expect(page).toHaveURL(`/payins/${payinId}`);
  await expect(heading(page, 'Detalle de la orden')).toBeVisible();
  await expect(liveState(page)).toHaveText('Preparando');
  const support = region(page, 'Datos para soporte');
  for (const [label, value] of [
    ['Referencia', /^\s*PAY-\S+\s*$/],
    ['ID del pay-in', payinId],
    ['Identificador de la orden', clientOrderId],
  ] as const) {
    await expect(labelledValue(support, page, label)).toHaveText(value);
    await expect(
      support.getByRole('button', { name: `Copiar: ${label}`, exact: true }),
    ).toBeVisible();
  }
  await expectNoPayerData(page);

  await markDocument(page);
  const simulator = startSimulator(payinId, 1000);
  try {
    await expect(liveState(page)).toHaveText('Pago completado', { timeout: 40_000 });
    expect(await simulator.exitCode).toBe(0);
  } finally {
    simulator.stop();
  }
  await expect(region(page, 'Historial').getByRole('listitem')).toHaveText([
    /^\s*Preparando\s*\d/,
    /^\s*Esperando pago\s*\d/,
    /^\s*Pago detectado\s*\d/,
    /^\s*Confirmado, por acreditar\s*\d/,
    /^\s*Pago completado\s*\d/,
  ]);
  const transaction = region(page, 'Transacciones').getByRole('listitem');
  await expect(transaction).toHaveCount(1);
  await expect(transaction.getByText('1,250.50 USDC', { exact: true })).toBeVisible();
  const hash = await transaction.getByText(HASH).innerText();
  await expect(transaction.getByRole('link', { name: /Ver en el explorador/ })).toHaveAttribute(
    'href',
    new RegExp(`^https://.+${hash}`),
  );
  await expectNoPayerData(page);
  await expectNotReloaded(page);
  await expectAccessible(page, 'the completed detail');

  await goTo(page, 'Saldos');
  await expectUsdcBalance(page, balanceBefore + ORDER_AMOUNT);
});

// Case 2 - Lost connection: outdated data are marked, and old orders are not shown as new results (failure path)
// Traces to: 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8
test('[8.2] [8.3] [8.4] [8.5] [8.6] [8.7] [8.8] marks outdated data and does not show old orders as new results', async ({
  page,
}) => {
  await page.goto('/login');
  await logIn(page);
  const { clientOrderId, payinId } = await createOrder(page);
  await goTo(page, 'Órdenes');
  await searchOrder(page, clientOrderId);

  const orderLink = page.getByRole('link', { name: payinId, exact: true });
  const table = region(page, 'Tabla de órdenes');
  const retry = button(page, 'Reintentar');
  await expect(orderRows(page)).toHaveCount(1);
  await expect(orderLink).toBeVisible();
  const shownTime = await updatedAt(page).innerText();
  const exactTime = (await updatedAt(page).getAttribute('datetime')) ?? '';
  expect(shownTime).toMatch(DATE_AND_TIME);

  const isList = (url: URL) => url.pathname === '/api/payins';
  await page.route(isList, (route) =>
    route.request().method() === 'GET' ? route.abort() : route.continue(),
  );
  await button(page, 'Actualizar').click();

  await expect(status(page).getByText(OUTDATED)).toBeVisible();
  await expect(orderLink).toBeVisible();
  await expect(updatedAt(page)).toHaveText(shownTime);
  await expect(updatedAt(page)).toHaveAttribute('datetime', exactTime);
  await expect(retry).toBeHidden();
  await expectAccessible(page, 'the outdated list');

  await page.getByLabel('Estado', { exact: true }).selectOption('Pago completado');
  await button(page, 'Filtrar').click();

  await expect(status(page).getByText(LOAD_FAILED)).toBeVisible();
  await expect(retry).toBeVisible();
  await expect(orderLink).toBeHidden();
  await expect(table).toBeHidden();
  await expect(page.getByText(OUTDATED)).toBeHidden();
  await expect(page.getByText('Actualizado:')).toBeHidden();
  await expectAccessible(page, 'the failed list');

  await page.unroute(isList);
  await tabTo(page, retry);
  await page.keyboard.press('Enter');

  await expect(
    status(page).getByText('Ninguna orden coincide con los filtros.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(LOAD_FAILED)).toBeHidden();
  await expect(retry).toBeHidden();
  await expect(table).toBeHidden();
  await expectVisibleFocus(heading(page, 'Órdenes'));
  await expectAccessible(page, 'the empty list');

  await button(page, 'Limpiar filtros').click();
  await expect(page).toHaveURL('/payins');
  await expect(orderLink).toBeVisible();
});

// Case 3 - A settled payment that the network reverts goes to review and leaves the balance (failure path)
// Traces to: 1.2, 1.5, 4.2, 4.3, 4.5, 5.1, 6.1, 6.7, 8.7, 8.8
test('[1.2] [1.5] [4.2] [4.3] [4.5] [5.1] [6.1] [6.7] [8.7] [8.8] sends a reverted payment to review and takes it out of the balance', async ({
  page,
  request,
}) => {
  await page.goto('/login');
  await logIn(page);
  const { payinId } = await createOrder(page);
  await goTo(page, 'Saldos');
  await expect(updatedAt(page)).toBeVisible();
  const balanceBefore = await usdcBalance(page);

  const simulator = startSimulator(payinId, 100);
  try {
    expect(await simulator.exitCode).toBe(0);
  } finally {
    simulator.stop();
  }
  await button(page, 'Actualizar').click();
  await expectUsdcBalance(page, balanceBefore + ORDER_AMOUNT);

  await page.goto(`/payins/${payinId}`);
  await expect(liveState(page)).toHaveText('Pago completado');
  const summary = region(page, 'Resumen');
  await expect(summary).toBeVisible();
  await expect(summary.getByText('Motivo', { exact: true })).toBeHidden();

  await markDocument(page);
  const reverted = await request.post(
    `http://localhost:8080/api/simulator/payins/${payinId}/events`,
    { data: { type: 'REORG' } },
  );
  expect(reverted.status()).toBe(200);

  await expect(liveState(page)).toHaveText('En revisión');
  // The definition that goes with the term "Motivo", and not any other text of the region.
  const reason = summary
    .getByText('Motivo', { exact: true })
    .locator('xpath=following-sibling::dd[1]');
  await expect(reason).toHaveText('Pago revertido');
  await expect(region(page, 'Historial').getByRole('listitem')).toHaveText([
    /^\s*Preparando\s*\d/,
    /^\s*Esperando pago\s*\d/,
    /^\s*Pago detectado\s*\d/,
    /^\s*Confirmado, por acreditar\s*\d/,
    /^\s*Pago completado\s*\d/,
    /^\s*En revisión\s*\d/,
  ]);
  const transaction = region(page, 'Transacciones').getByRole('listitem');
  await expect(transaction).toHaveCount(1);
  await expect(transaction.getByText('Revertida por la red', { exact: true })).toBeVisible();
  await expectNotReloaded(page);
  await expectAccessible(page, 'the reverted detail');

  await goTo(page, 'En revisión');
  const orderLink = page.getByRole('link', { name: payinId, exact: true });
  const row = orderRows(page).filter({ has: orderLink });
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('cell', { name: 'Pago revertido', exact: true })).toBeVisible();
  await expect(orderLink).toHaveAttribute('href', `/payins/${payinId}`);
  const underReview = orderRows(page).filter({
    has: page.getByRole('cell', { name: 'En revisión', exact: true }),
  });
  await expect(underReview).toHaveCount(await orderRows(page).count());
  await expectAccessible(page, 'the tray');

  await goTo(page, 'Saldos');
  await expectUsdcBalance(page, balanceBefore);
});
