import { describe, expect, it } from 'vitest';
import { DailyTargets, z } from './index.ts';

describe('schema/zod.ts', () => {
  it('sets Zod to jitless once the schema barrel is imported (ADR-0005 CSP)', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('re-exports the z that builds the core schemas, so parsing works unchanged', () => {
    const targets = { energyKcal: 2400, proteinG: 160, fatG: 70, carbsG: 280, fiberG: 34 };
    expect(DailyTargets.parse(targets)).toEqual(targets);
    expect(z.object({ n: z.number().int() }).safeParse({ n: 1.5 }).success).toBe(false);
  });
});
