import { describe, expect, it } from 'vitest';
import { kgToLb, roundLb } from '@castiron/core/units';

// Proves the web app resolves @castiron/core subpath exports through the workspace link.
describe('@castiron/core workspace link', () => {
  it('resolves @castiron/core/units', () => {
    expect(roundLb(kgToLb(100))).toBe(220);
  });
});
