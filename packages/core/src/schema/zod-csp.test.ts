import { afterAll, describe, expect, it } from 'vitest';

/**
 * Zod probes for `eval` with `new Function('')` when it builds its first object schema, unless `jitless` is already
 * set. Under the web app's CSP (ADR-0005) that probe raises a `securitypolicyviolation`, so core must set `jitless`
 * before any schema exists (`schema/zod.ts`). This file proves it: it counts every use of the global `Function`
 * from before core is first loaded. It must not import core statically, because static imports run before the
 * counter is installed; and it runs in its own module graph (vitest isolates test files), so core and Zod load
 * fresh here.
 */
const RealFunction = globalThis.Function;
let uses = 0;
globalThis.Function = new Proxy(RealFunction, {
  construct(target, args: unknown[], newTarget: NewableFunction) {
    uses += 1;
    return Reflect.construct(target, args, newTarget) as object;
  },
  apply(target, thisArg: unknown, args: unknown[]) {
    uses += 1;
    return Reflect.apply(target, thisArg, args) as unknown;
  },
});

afterAll(() => {
  globalThis.Function = RealFunction;
});

interface ZodGlobal {
  __zod_globalConfig?: { jitless?: boolean };
}

/**
 * The test dynamically imports the whole core barrel, which takes about 0.5-2.4 s idle; its timeout is about 10 times
 * that, so it passes while other CI jobs load the machine (B1 follow-up 2). The global Vitest timeout stays unchanged.
 */
const IMPORT_TIMEOUT_MS = 30_000;

describe('Zod never calls Function under core (ADR-0005 CSP)', () => {
  it(
    'builds and parses schemas with zero Function constructions',
    async () => {
      // Precondition: nothing has set jitless yet, so the test would catch a probe.
      expect((globalThis as ZodGlobal).__zod_globalConfig?.jitless).not.toBe(true);

      const core = await import('./index.ts');
      const { z } = core;

      const schema = z.looseObject({
        name: z.string().min(1),
        sets: z.array(z.object({ reps: z.number().int(), load: z.number().nullable() })),
      });
      expect(schema.parse({ name: 'Squat', sets: [{ reps: 5, load: 100 }] }).sets).toHaveLength(1);
      expect(schema.safeParse({ name: '', sets: [] }).success).toBe(false);
      expect(
        core.DailyTargets.safeParse({ energyKcal: 1, proteinG: 1, fatG: 1, carbsG: 1, fiberG: 1 })
          .success,
      ).toBe(true);
      expect(core.TABLES.waterLogs.record.safeParse({}).success).toBe(false);

      expect(uses).toBe(0);
      expect(z.config().jitless).toBe(true);

      // The counter itself works: Zod's probe is `new Function('')` through the global.
      Reflect.construct(globalThis.Function, ['']);
      expect(uses).toBe(1);
    },
    IMPORT_TIMEOUT_MS,
  );
});
