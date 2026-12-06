import { describe, expect, it } from 'vitest';
import usePressSource from '../../../../node_modules/react-aria/dist/private/interactions/usePress.mjs?raw';
import indexHtml from '../../index.html?raw';

/**
 * Upgrade tripwire for React Aria `usePress`'s strict-CSP style sentinel (ADR-0005).
 *
 * `react-aria` skips injecting an inline `<style>` tag when `index.html` already has an element
 * with `id="react-aria-pressable-style"` and our external stylesheet (`src/app/styles.css`,
 * verified in production builds by `e2e/shell.spec.ts`) defines `[data-react-aria-pressable]`.
 * If an upgrade moves `usePress.mjs` or renames either identifier, this test fails loudly rather
 * than skipping.
 */
describe('React Aria strict-CSP pressable style sentinel', () => {
  it('matches the STYLE_ID and PRESSABLE_ATTRIBUTE in the installed react-aria usePress implementation', () => {
    expect(usePressSource).toContain('react-aria-pressable-style');
    expect(usePressSource).toContain('data-react-aria-pressable');
  });

  it('keeps the matching sentinel meta element in index.html', () => {
    expect(indexHtml).toContain('id="react-aria-pressable-style"');
  });
});
