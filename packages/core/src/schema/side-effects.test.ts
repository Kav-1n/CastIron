import { describe, expect, it } from 'vitest';
import manifest from '../../package.json' with { type: 'json' };

describe('package.json sideEffects (ADR-0005 CSP)', () => {
  it('keeps schema/zod.ts as a side-effect module, so a bundler never drops its jitless setup', () => {
    // zod.ts sets Zod to jitless before any schema is built. With `sideEffects: false`, a bundler could tree-shake
    // that module body away and Zod would fall back to `new Function`, which the CSP forbids.
    expect(Array.isArray(manifest.sideEffects)).toBe(true);
    expect(manifest.sideEffects).toContain('./src/schema/zod.ts');
  });
});
