import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./simulate-payin.mjs', import.meta.url));
const payinId = '7f3c1c2e-9a51-4d0b-8a57-0f3f6f0a2b11';

/** A simulator that answers each request with the next reply and records what it received. */
async function stubSimulator(t, replies) {
  const requests = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push({ method: request.method, url: request.url, body: JSON.parse(body) });
    const [status, reply] = replies[requests.length - 1] ?? [500, { code: 'UNEXPECTED_REQUEST' }];
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(reply));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return { requests, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function run(...args) {
  const child = spawn(process.execPath, [script, ...args], { timeout: 10_000 });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const [exitCode] = await once(child, 'close');
  return { exitCode, stdout, stderr };
}

const result = (status, version, confirmations) => [200, { status, version, confirmations }];

test('[9.13] sends every event in order and adds confirmations one at a time until CONFIRMED', async (t) => {
  const simulator = await stubSimulator(t, [
    result('AWAITING_PAYMENT', 2, 0),
    result('DETECTED', 3, 0),
    result('DETECTED', 4, 1),
    result('DETECTED', 5, 2),
    result('DETECTED', 6, 3),
    result('DETECTED', 7, 4),
    result('CONFIRMED', 8, 5),
    result('SETTLED', 9, 5),
  ]);

  const { exitCode, stdout, stderr } = await run(payinId, '--delay', '0', '--base-url', simulator.baseUrl);

  assert.equal(stderr, '');
  assert.equal(exitCode, 0);
  const oneConfirmation = { type: 'ADD_CONFIRMATIONS', count: 1 };
  assert.deepEqual(
    simulator.requests.map((request) => request.body),
    [
      { type: 'ASSIGN_ADDRESS' },
      { type: 'DETECT_PAYMENT' },
      ...Array(5).fill(oneConfirmation),
      { type: 'SETTLE' },
    ],
  );
  for (const request of simulator.requests) {
    assert.equal(request.method, 'POST');
    assert.equal(request.url, `/api/simulator/payins/${payinId}/events`);
  }
  assert.match(stdout, /SETTLED/);
});

test('prints the error code and exits with a non-zero status', async (t) => {
  const simulator = await stubSimulator(t, [[409, { code: 'INVALID_TRANSITION' }]]);

  const { exitCode, stderr } = await run(payinId, '--delay', '0', '--base-url', simulator.baseUrl);

  assert.notEqual(exitCode, 0);
  assert.match(stderr, /INVALID_TRANSITION/);
  assert.equal(simulator.requests.length, 1);
});

test('fails with usage help without a payin_id', async () => {
  const { exitCode, stderr } = await run();

  assert.notEqual(exitCode, 0);
  assert.match(stderr, /Usage: node scripts\/simulate-payin\.mjs <payin_id>/);
});
