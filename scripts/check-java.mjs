// Finds out, before starting anything, whether Maven will be able to run the BFF.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const REQUIRED = 21;
const HELP = 'See the section about JAVA_HOME in the README.';

/** What is wrong with the Java that Maven would use, or `null` if nothing is. */
export function javaProblem(env = process.env, run = spawnSync) {
  const home = env.JAVA_HOME;
  const java = home ? join(home, 'bin', 'java') : 'java';
  const { status, stderr } = run(java, ['-version'], { env, encoding: 'utf8' });
  if (status !== 0) {
    return home
      ? `JAVA_HOME has no Java that works: ${home}. ${HELP}`
      : `Java was not found: JAVA_HOME is not set in this terminal. ${HELP}`;
  }
  // Until Java 8 the versions were written as 1.8.
  const major = /version "(?:1\.)?(\d+)/.exec(stderr)?.[1];
  // An unknown format is not a reason to stop: Maven will tell.
  return major && Number(major) < REQUIRED
    ? `The BFF needs Java ${REQUIRED} or later, and found Java ${major}. ${HELP}`
    : null;
}
