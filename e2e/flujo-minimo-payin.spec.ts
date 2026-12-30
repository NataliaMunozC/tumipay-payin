import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type Request } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const TEST_NOTICE = 'Entorno de prueba: la transacción es simulada. No envíes fondos reales.';
const HASH = /^0x[0-9a-fA-F]{64}$/;

interface FieldValue {
  label: string;
  value: string;
  /** What is typed to choose the option of a list. */
  keys?: string;
}

/** The required fields, in the order of the form. */
const validOrder = (): FieldValue[] => [
  { label: 'Identificador de la orden', value: `e2e-${randomUUID()}` },
  { label: 'Activo', value: 'USDC' },
  { label: 'Red', value: 'POLYGON' },
  { label: 'Monto', value: '1250.50' },
  { label: 'Código de país', value: 'CO' },
  { label: 'Tipo de documento', value: 'CC', keys: 'C' },
  { label: 'Número de documento', value: '1000000' },
  { label: 'Nombre o razón social', value: 'Pagador Demo' },
  { label: 'Correo electrónico', value: 'pagador@example.com' },
];

const submitButton = (page: Page) => page.getByRole('button', { name: 'Crear orden de cobro' });
const createdHeading = (page: Page) => page.getByRole('heading', { name: 'Orden creada' });
const paymentLink = (page: Page) =>
  page.getByRole('region', { name: 'Orden creada' }).getByRole('link');

/** By CSS: the label is a paragraph that is not associated with its value. */
const labelledValue = (page: Page, label: string) =>
  page
    .locator('app-address-display')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('p.font-mono');

const isCreateRequest = (request: Request) =>
  request.method() === 'POST' && new URL(request.url()).pathname === '/api/payins';

async function logIn(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Entrar como comercio demo' }).click();
  await expect(submitButton(page)).toBeEnabled();
}

async function fillOrder(page: Page, order: FieldValue[]) {
  for (const { label, value } of order) {
    const field = page.getByLabel(label, { exact: true });
    if (await field.evaluate((element) => element instanceof HTMLSelectElement)) {
      await field.selectOption(value);
    } else {
      await field.fill(value);
    }
  }
}

async function expectAccessible(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  // Only ids and counts: the HTML and the selectors of axe could carry the link token.
  const found = violations.map(({ id, nodes }) => `${id} (${nodes.length})`);
  expect(found, `axe on ${screen}`).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page, screen: string) {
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

/** Records every state that the page shows. A reload would empty the list. */
function recordStates() {
  const states: string[] = [];
  Object.assign(window, { shownStates: states });
  new MutationObserver(() => {
    const state = document.querySelector('app-status-badge')?.textContent?.trim();
    if (state && state !== states.at(-1)) states.push(state);
  }).observe(document, { childList: true, characterData: true, subtree: true });
}

const shownStates = (page: Page) =>
  page.evaluate(() => (window as unknown as { shownStates: string[] }).shownStates);

function startSimulator(payinId: string) {
  const args = ['scripts/simulate-payin.mjs', payinId, '--delay', '3000'];
  const child = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'] });
  const exitCode = new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
  // If the test fails before awaiting it, this avoids an unhandled rejection.
  exitCode.catch(() => undefined);
  return { exitCode, stop: () => child.kill() };
}

// Case 1 - Create an order and follow its payment to the end (happy path)
// Traces to: 1.1, 1.3, 3.5, 4.1, 4.2, 5.1, 5.12, 5.13, 6.2, 6.4, 7.1-7.9, 7.12, 9.13, 11.1, 11.2,
// 11.6
const happyPathName =
  '[1.1] [1.3] [3.5] [4.1] [4.2] [5.1] [5.12] [5.13] [6.2] [6.4] ' +
  '[7.1] [7.2] [7.3] [7.4] [7.5] [7.6] [7.7] [7.8] [7.9] [7.12] [9.13] [11.1] [11.2] [11.6] ' +
  'creates an order with the keyboard and follows its payment';
test(happyPathName, async ({ page, context, browser }) => {
  test.setTimeout(90_000);
  await context.addInitScript(recordStates);
  const order = validOrder();

  await page.goto('/');
  await expect(page).toHaveURL('/login');
  const loginButton = page.getByRole('button', { name: 'Entrar como comercio demo' });
  await expect(loginButton).toBeVisible();
  await expectAccessible(page, 'login');
  await expectNoHorizontalScroll(page, 'login');

  await tabTo(page, loginButton);
  await expectVisibleFocus(loginButton);
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/payins/new');
  await expect(submitButton(page)).toBeEnabled();
  await expectAccessible(page, 'the empty form');
  await expectNoHorizontalScroll(page, 'the empty form');

  for (const { label, value, keys } of order) {
    const field = page.getByLabel(label, { exact: true });
    await tabTo(page, field);
    await page.keyboard.type(keys ?? value);
    await expect(field).toHaveValue(value);
  }
  await tabTo(page, submitButton(page));
  await expectVisibleFocus(submitButton(page));
  await page.keyboard.press('Enter');

  await expect(createdHeading(page)).toBeVisible();
  await expect(paymentLink(page)).toBeVisible();
  const payinIdText = labelledValue(page, 'ID del pay-in (payin_id)');
  await expect(payinIdText).toHaveText(/^\s*[0-9a-f-]{36}\s*$/);
  for (const name of ['Copiar: Enlace de pago', 'Copiar: ID del pay-in (payin_id)']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expectAccessible(page, 'the created order');
  await expectNoHorizontalScroll(page, 'the created order');
  const payinId = (await payinIdText.innerText()).trim();

  const popup = page.waitForEvent('popup');
  await paymentLink(page).click();
  const payment = await popup;

  const completed = payment.getByText('Pago completado', { exact: true });
  const clientOrderId = order[0].value;
  const privateValues = [
    payinId,
    clientOrderId,
    '1000000',
    'Pagador Demo',
    'pagador@example.com',
  ];
  // Checks the state first, because some states last only 3 seconds.
  const expectState = async (state: string, timeout: number) => {
    await expect(payment.getByText(state, { exact: true })).toBeVisible({ timeout });
    await expect(payment.getByText(TEST_NOTICE, { exact: true })).toBeVisible();
    if (state !== 'Pago completado') await expect(completed).toBeHidden();
    for (const value of privateValues) {
      await expect(payment.locator('body')).not.toContainText(value, { ignoreCase: true });
    }
  };

  await expectState('Preparando', 10_000);
  await expect(payment.getByText('Estamos preparando tu dirección de pago.')).toBeVisible();
  await expect(payment.getByText('Dirección de depósito')).toBeHidden();

  const simulator = startSimulator(payinId);
  try {
    await expectState('Esperando pago', 10_000);
    const instructions = payment.getByRole('region', { name: 'Datos para el pago' });
    await expect(instructions.getByText('1,250.50 USDC', { exact: true })).toBeVisible();
    await expect(instructions.getByText('POLYGON', { exact: true })).toBeVisible();
    await expect(instructions.getByText(/^0x[0-9a-fA-F]{40}$/)).toBeVisible();
    for (const name of ['Copiar: Monto', 'Copiar: Dirección de depósito']) {
      await expect(instructions.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(
      instructions.getByText(
        'Envía solo USDC por la red POLYGON. Si usas otra red u otro activo, puedes perder los fondos.',
        { exact: true },
      ),
    ).toBeVisible();
    // Loaded on demand: axe must see the final screen.
    await expect(instructions.getByRole('img')).toBeVisible();
    await expectAccessible(payment, 'Esperando pago');
    await expectNoHorizontalScroll(payment, 'Esperando pago');

    await expectState('Pago detectado', 10_000);
    await expect(
      payment.getByText('Vimos tu transferencia. Aún no está confirmada.', { exact: true }),
    ).toBeVisible();
    await expect(payment.getByText(/^\d+ de 5$/)).toBeVisible();
    await expect(payment.getByText('Hash de la transacción', { exact: true })).toBeVisible();
    const hash = await payment.getByText(HASH).innerText();
    await expect(payment.getByRole('link', { name: /Ver en el explorador/ })).toHaveAttribute(
      'href',
      new RegExp(`^https://.+/tx/${hash}$`),
    );
    await expectAccessible(payment, 'Pago detectado');
    await expectNoHorizontalScroll(payment, 'Pago detectado');

    await expectState('Confirmado, por acreditar', 30_000);

    await expectState('Pago completado', 10_000);
    const summary = payment.getByRole('region', { name: 'Resumen del pago' });
    await expect(summary.getByText('1,250.50 USDC', { exact: true })).toBeVisible();
    await expect(summary.getByText(hash, { exact: true })).toBeVisible();
    await expectAccessible(payment, 'Pago completado');
    await expectNoHorizontalScroll(payment, 'Pago completado');

    expect(await shownStates(payment)).toEqual([
      'Preparando',
      'Esperando pago',
      'Pago detectado',
      'Confirmado, por acreditar',
      'Pago completado',
    ]);
    expect(await simulator.exitCode).toBe(0);
  } finally {
    simulator.stop();
  }

  const visitor = await browser.newContext();
  try {
    const visitorPage = await visitor.newPage();
    await visitorPage.goto(payment.url());
    await expect(visitorPage.getByText('Pago completado', { exact: true })).toBeVisible();
    await expect(visitorPage.getByRole('button', { name: /Entrar/ })).toBeHidden();
  } finally {
    await visitor.close();
  }
});

// Case 2 - An invalid order is explained and never sent (failure path)
// Traces to: 3.2, 4.3, 4.9, 11.1, 11.2
test('[3.2] [4.3] [4.9] [11.1] [11.2] explains an invalid order and does not send it', async ({
  page,
}) => {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (isCreateRequest(request)) sent.push(request);
  });
  await logIn(page);
  const amount = page.getByLabel('Monto', { exact: true });
  const email = page.getByLabel('Correo electrónico', { exact: true });

  await fillOrder(page, validOrder());
  await amount.fill('10.1234567');
  await email.fill('sin-arroba');
  await submitButton(page).click();

  // The description of the amount also has its hint.
  await expect(amount).toHaveAccessibleDescription(
    'Usa punto para los decimales y no separes los miles. Por ejemplo, 1250.50. ' +
      'Tiene más decimales de los permitidos.',
  );
  await expect(email).toHaveAccessibleDescription('El formato no es válido.');
  await expect(amount).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue('10.1234567');
  await expectAccessible(page, 'the form with errors');
  await expect(createdHeading(page)).toBeHidden();
  expect(sent).toHaveLength(0);

  await amount.fill('10.123456');
  await email.fill('pagador@example.com');
  await submitButton(page).click();

  await expect(createdHeading(page)).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0].postDataJSON().amount).toBe('10123456');
});

// Case 3 - A lost response does not create the order twice (failure path)
// Traces to: 5.5, 5.9, 5.10, 10.2, 10.3
test('[5.5] [5.9] [5.10] [10.2] [10.3] returns the same order after a lost response', async ({
  page,
}) => {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (isCreateRequest(request)) sent.push(request);
  });
  const lost = Promise.withResolvers<{ status: number; body: Record<string, string> }>();
  const release = Promise.withResolvers<void>();
  let first = true;
  await page.route('**/api/payins', async (route) => {
    if (!isCreateRequest(route.request()) || !first) return route.continue();
    first = false;
    const response = await route.fetch();
    lost.resolve({ status: response.status(), body: await response.json() });
    await release.promise;
    await route.abort();
  });
  await logIn(page);
  const order = validOrder();
  await fillOrder(page, order);
  await submitButton(page).click();

  const { status, body } = await lost.promise;
  expect(status).toBe(201);
  const submitting = page.getByRole('button', { name: 'Creando orden…' });
  await expect(submitting).toHaveAttribute('aria-disabled', 'true');
  // Forced, because Playwright waits for a button with aria-disabled to be enabled.
  await submitting.click({ force: true });
  release.resolve();

  await expect(
    page.getByText('Ocurrió un error inesperado. Intenta de nuevo.', { exact: true }),
  ).toBeVisible();
  await expect(createdHeading(page)).toBeHidden();
  for (const { label, value } of order) {
    await expect(page.getByLabel(label, { exact: true })).toHaveValue(value);
  }
  expect(sent).toHaveLength(1);

  const retried = page.waitForResponse((response) => isCreateRequest(response.request()));
  await page.getByRole('button', { name: 'Reintentar' }).click();
  expect((await retried).status()).toBe(200);

  await expect(createdHeading(page)).toBeVisible();
  expect(sent).toHaveLength(2);
  const [firstKey, secondKey] = sent.map((request) => request.headers()['idempotency-key']);
  expect(firstKey).toBeTruthy();
  expect(secondKey).toBe(firstKey);
  await expect(labelledValue(page, 'ID del pay-in (payin_id)')).toHaveText(body['payin_id']);
  // Compared as a boolean, so a failure does not print the link token.
  const sameLink = (await paymentLink(page).getAttribute('href')) === body['payment_url'];
  expect(sameLink, 'the link is the one of the first response').toBe(true);
});
