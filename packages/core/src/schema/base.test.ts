/**
 * `@castiron/core/schema/base` loads without Zod (B4c). Every module that builds a schema is mocked to throw when it
 * loads, so importing `base.ts` fails if it (or anything it imports) reaches Zod, `common.ts`, the envelope, the
 * registry or a table module. `npm run check:bundle` checks the same thing for the web app's initial route.
 */
import { describe, expect, it, vi } from 'vitest';

// Hoisted with the vi.mock calls below, which run before the imports.
const { loaded } = vi.hoisted(() => ({
  loaded: (what: string): never => {
    throw new Error(`${what} must not load with schema/base`);
  },
}));

vi.mock('zod', () => loaded('zod'));
vi.mock('./zod.ts', () => loaded('schema/zod.ts'));
vi.mock('./common.ts', () => loaded('schema/common.ts'));
vi.mock('./envelope.ts', () => loaded('schema/envelope.ts'));
vi.mock('./define.ts', () => loaded('schema/define.ts'));
vi.mock('./registry.ts', () => loaded('schema/registry.ts'));
vi.mock('./index.ts', () => loaded('schema/index.ts'));

describe('schema/base', () => {
  it('loads without Zod, common.ts, the registry or a table module', async () => {
    const base = await import('./base.ts');
    expect(base.TABLE_NAMES).toHaveLength(16);
    expect(base.SETTINGS_DEFAULTS.units.mass).toBe('kg');
    expect(base.TARGETS_DEFAULTS.mode).toBe('adaptive');
    expect(base.SINGLETON_IDS.settings).toMatch(/^0{8}-/);
  });

  it('really blocks the Zod modules in this file (the check above is not vacuous)', async () => {
    // Vitest wraps an error thrown by a mock factory in its own "error when mocking a module" message.
    const blocked = /must not load|error when mocking a module/;
    await expect(import('./common.ts')).rejects.toThrow(blocked);
    await expect(import('./tables/settings.ts')).rejects.toThrow(blocked);
  });
});
