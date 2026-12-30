// Leads an existing order through one payment scenario through the simulator of the BFF (dev profile only).
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

/** Adds confirmations one at a time. The BFF decides how many are enough. */
const UNTIL_CONFIRMED = Symbol('until confirmed');

const ASSIGN = { type: 'ASSIGN_ADDRESS' };
const DETECT = { type: 'DETECT_PAYMENT' };
const ONE_CONFIRMATION = { type: 'ADD_CONFIRMATIONS', count: 1 };
const SETTLE = { type: 'SETTLE' };

const SCENARIOS = new Map([
  ['exact', [ASSIGN, DETECT, UNTIL_CONFIRMED, SETTLE]],
  ['underpaid', [ASSIGN, { ...DETECT, amount: 'LOWER' }, UNTIL_CONFIRMED]],
  ['overpaid', [ASSIGN, { ...DETECT, amount: 'HIGHER' }, UNTIL_CONFIRMED]],
  ['late', [ASSIGN, { type: 'EXPIRE' }, DETECT]],
  ['expired', [ASSIGN, { type: 'EXPIRE' }]],
  ['reorg', [ASSIGN, DETECT, ONE_CONFIRMATION, { type: 'REORG' }]],
  [
    'duplicate',
    [ASSIGN, DETECT, { type: 'REPEAT_PAYMENT' }, { type: 'REPEAT_UPDATE' }, UNTIL_CONFIRMED, SETTLE],
  ],
  // The older update says AWAITING_PAYMENT: a page that accepted it would go back a step.
  ['out-of-order', [ASSIGN, DETECT, { type: 'REPEAT_PREVIOUS_UPDATE' }, UNTIL_CONFIRMED, SETTLE]],
  ['failed', [ASSIGN, DETECT, UNTIL_CONFIRMED, { type: 'FAIL' }]],
]);

const scenarioNames = [...SCENARIOS.keys()].join(', ');

const usage = `Usage: node scripts/simulate-payin.mjs <payin_id> [--scenario exact] [--delay 4000] [--base-url http://localhost:8080]
Scenarios: ${scenarioNames}`;

function readArguments() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      scenario: { type: 'string', default: 'exact' },
      // Longer than the polling interval of the payment page, so that it shows every step.
      delay: { type: 'string', default: '4000' },
      'base-url': { type: 'string', default: 'http://localhost:8080' },
    },
  });
  const delay = Number(values.delay);
  if (positionals.length !== 1 || !Number.isInteger(delay) || delay < 0) {
    throw new Error(usage);
  }
  const steps = SCENARIOS.get(values.scenario);
  if (!steps) {
    throw new Error(`Unknown scenario. Valid ones: ${scenarioNames}`);
  }
  return { payinId: positionals[0], steps, delay, baseUrl: values['base-url'] };
}

async function simulate({ payinId, steps, delay, baseUrl }) {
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

  let status;
  for (const [index, step] of steps.entries()) {
    if (step === UNTIL_CONFIRMED) {
      while (status === 'DETECTED') {
        await sleep(delay);
        status = await send(ONE_CONFIRMATION);
      }
    } else {
      if (index > 0) await sleep(delay);
      status = await send(step);
    }
  }
}

try {
  await simulate(readArguments());
} catch (error) {
  // fetch reports a refused connection only in the cause.
  console.error(error.cause ? `${error.message}: ${error.cause.code}` : error.message);
  process.exitCode = 1;
}
