// Walks an existing order to SETTLED through the simulator of the BFF (dev profile only).
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const usage =
  'Usage: node scripts/simulate-payin.mjs <payin_id> [--delay 4000] [--base-url http://localhost:8080]';

function readArguments() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      // Longer than the polling interval of the payment page, so that it shows every step.
      delay: { type: 'string', default: '4000' },
      'base-url': { type: 'string', default: 'http://localhost:8080' },
    },
  });
  const delay = Number(values.delay);
  if (positionals.length !== 1 || !Number.isInteger(delay) || delay < 0) {
    throw new Error(usage);
  }
  return { payinId: positionals[0], delay, baseUrl: values['base-url'] };
}

async function simulate({ payinId, delay, baseUrl }) {
  const url = new URL(`/api/simulator/payins/${encodeURIComponent(payinId)}/events`, baseUrl);

  async function send(event) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`${event.type} failed: ${body.code ?? `HTTP ${response.status}`}`);
    }
    console.log(`${event.type}: ${body.status} (${body.confirmations} confirmations)`);
    return body.status;
  }

  async function sendLater(event) {
    await sleep(delay);
    return send(event);
  }

  await send({ type: 'ASSIGN_ADDRESS' });
  let status = await sendLater({ type: 'DETECT_PAYMENT' });
  // The BFF decides how many confirmations are enough.
  while (status === 'DETECTED') {
    status = await sendLater({ type: 'ADD_CONFIRMATIONS', count: 1 });
  }
  await sendLater({ type: 'SETTLE' });
}

try {
  await simulate(readArguments());
} catch (error) {
  // fetch reports a refused connection only in the cause.
  console.error(error.cause ? `${error.message}: ${error.cause.code}` : error.message);
  process.exitCode = 1;
}
