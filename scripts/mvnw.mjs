// Runs the BFF's Maven wrapper with the given goals, on Windows and Unix.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const isWindows = process.platform === 'win32';
const { status, error } = spawnSync(
  isWindows ? '.\\mvnw.cmd' : './mvnw',
  process.argv.slice(2),
  {
    cwd: fileURLToPath(new URL('../bff/', import.meta.url)),
    stdio: 'inherit',
    shell: isWindows, // Node refuses to start .cmd files without a shell.
  },
);

if (error) console.error(error.message);
process.exit(status ?? 1);
