// Starts the whole application for development: PostgreSQL, the BFF and the frontend.
// It ends with Ctrl+C, or when one of the two stops, and leaves neither running.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { javaProblem } from './check-java.mjs';

const isWindows = process.platform === 'win32';
const folder = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const problem = javaProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}

const database = spawnSync('docker', ['compose', 'up', '-d', '--wait'], {
  cwd: folder(''),
  stdio: 'inherit',
});
if (database.status !== 0) {
  console.error('PostgreSQL did not start. Is Docker running?');
  process.exit(1);
}

const children = [];
let stopping = false;

function start(name, command, args, options) {
  // Without a keyboard, so that nothing waits for an answer.
  const child = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
  child.on('error', (error) => stop(`${name}: ${error.message}`));
  child.on('exit', () => stop(`${name} stopped`));
  children.push(child);
}

/** Without a reason it was asked for, with Ctrl+C or a signal. */
function stop(reason) {
  if (stopping) return;
  stopping = true;
  if (reason) {
    console.error(`${reason}. Stopping the application.`);
    process.exitCode = 1;
  }
  for (const child of children) {
    if (isWindows) {
      // `kill` would only end the first process, and Maven runs the BFF in another one.
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      child.kill();
    }
  }
}

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

start('BFF', isWindows ? '.\\mvnw.cmd' : './mvnw', ['spring-boot:run'], {
  cwd: folder('bff'),
  env: { ...process.env, SPRING_PROFILES_ACTIVE: 'dev' },
  shell: isWindows, // Node refuses to start .cmd files without a shell.
});
start('Frontend', process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'serve'], {
  cwd: folder('frontend'),
});
