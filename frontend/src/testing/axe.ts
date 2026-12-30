import axe from 'axe-core';
import { expect } from 'vitest';

/** Fails with the rule and the HTML of each accessibility violation inside `element`. */
export async function expectNoAxeViolations(element: Element): Promise<void> {
  const { violations } = await axe.run(element, {
    // jsdom does not render, so it cannot measure contrast. The e2e tests do.
    rules: { 'color-contrast': { enabled: false } },
  });

  expect(
    violations.map(({ id, help, nodes }) => ({ id, help, html: nodes.map((node) => node.html) })),
  ).toEqual([]);
}
