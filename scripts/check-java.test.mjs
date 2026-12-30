import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { javaProblem } from './check-java.mjs';

/** Answers as `java -version`, which writes to stderr, and records the command. */
function fakeJava(version) {
  const commands = [];
  const run = (command) => {
    commands.push(command);
    return { status: 0, stderr: `openjdk version "${version}" 2026-10-20\n` };
  };
  return { commands, run };
}

test('uses the Java of JAVA_HOME, as Maven does', () => {
  const { commands, run } = fakeJava('21.0.13');

  assert.equal(javaProblem({ JAVA_HOME: 'some-jdk' }, run), null);
  assert.deepEqual(commands, [join('some-jdk', 'bin', 'java')]);
});

test('without JAVA_HOME, uses the Java of the PATH', () => {
  const { commands, run } = fakeJava('25');

  assert.equal(javaProblem({}, run), null);
  assert.deepEqual(commands, ['java']);
});

test('without any Java, says that JAVA_HOME is missing', () => {
  const problem = javaProblem({ PATH: '' });

  assert.match(problem, /JAVA_HOME is not set/);
  assert.match(problem, /README/);
});

test('a JAVA_HOME without Java is named in the message', () => {
  assert.match(javaProblem({ JAVA_HOME: 'missing-jdk' }), /JAVA_HOME.*missing-jdk/);
});

for (const [version, major] of [
  ['17.0.2', '17'],
  ['1.8.0_392', '8'],
]) {
  test(`rejects Java ${major} and says which one is needed`, () => {
    const problem = javaProblem({ JAVA_HOME: 'old-jdk' }, fakeJava(version).run);

    assert.match(problem, new RegExp(`Java 21.*found Java ${major}\\b`));
  });
}
