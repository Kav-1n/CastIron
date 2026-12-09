import { describe, expect, it } from 'vitest';
import { safeBackHref } from './backHref';

describe('safeBackHref', () => {
  it('accepts only the given route as a back target', () => {
    const path = '/train/history';
    expect(safeBackHref(path, path)).toBe(path);
    expect(safeBackHref(`${path}?program=p1&month=2026-12`, path)).toBe(
      `${path}?program=p1&month=2026-12`,
    );
    for (const bad of [
      undefined,
      42,
      '',
      'https://example.com/train/history',
      '//example.com/train/history',
      '/\\example.com',
      '/train/historyx',
      '/train/exercises',
      `${path}?q=a b`,
      `${path}?q=1#top`,
      `${path}?next=//evil`,
      `${path}?q=${'x'.repeat(600)}`,
      `${path}\u0000`,
      'javascript:alert(1)',
    ]) {
      expect(safeBackHref(bad, path)).toBeNull();
    }
  });
});
