/** `customFoods.gPerMl` (B1 follow-up 1): bounds, both bases, the additive default and merge/size behaviour. */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { fieldsArb, hlcArb, recordArb } from '../../testing/arbitraries.ts';
import { canonicalByteLength, canonicalJson, utf8ByteLength } from '../../sync/canonical.ts';
import { merge } from '../../sync/merge.ts';
import { maxFieldHlc, type Envelope } from '../envelope.ts';
import { applyDefaults, parseRecord, TABLES } from '../registry.ts';
import { customFoods, G_PER_ML_MAX, GPerMl } from './customFoods.ts';

type Json = Record<string, unknown>;

const [SAMPLE] = fc.sample(fieldsArb('customFoods'), { numRuns: 1, seed: 11 });
const base = (): Json => JSON.parse(JSON.stringify(SAMPLE)) as Json;
const withDensity = (gPerMl: unknown, unit: 'g' | 'ml' = 'g'): Json => {
  const fields = base();
  return { ...fields, gPerMl, per: { ...(fields['per'] as Json), unit } };
};
const valid = (fields: Json): boolean => customFoods.fields.safeParse(fields).success;

/**
 * Timeout for the slowest property test here (about 0.3-0.8 s idle): about 10 times that and at least 30 s, so it
 * passes while other CI jobs load the machine (B1 follow-up 2). The global Vitest timeout stays unchanged.
 */
const SLOW_TEST_TIMEOUT_MS = 30_000;

const without = (object: object, key: string): Json =>
  Object.fromEntries(Object.entries(object).filter(([k]) => k !== key));

/** `record` as a client from before `gPerMl` existed stored it: no value and no HLC for it. */
function predating(record: Envelope): Envelope {
  const fieldHlc = without(record.fieldHlc, 'gPerMl') as Record<string, string>;
  return {
    ...without(record, 'gPerMl'),
    fieldHlc,
    hlc: maxFieldHlc(fieldHlc) ?? record.hlc,
  } as unknown as Envelope;
}

describe('customFoods.gPerMl', () => {
  it('caps the density at 5 g/ml', () => {
    expect(G_PER_ML_MAX).toBe(5);
  });

  it.each([null, 0.91, 1, 5, Number.MIN_VALUE])('accepts %s', (value) => {
    expect(valid(withDensity(value))).toBe(true);
  });

  it.each([0, -0, -1, 5.0001, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '1'])(
    'rejects %s',
    (value) => {
      expect(valid(withDensity(value))).toBe(false);
    },
  );

  it('rejects a missing gPerMl in the fields schema (the default fills it on read)', () => {
    expect(valid(without(base(), 'gPerMl'))).toBe(false);
  });

  it.each(['g', 'ml'] as const)('is allowed on a per-100 %s food', (unit) => {
    expect(valid(withDensity(0.91, unit))).toBe(true);
    expect(valid(withDensity(null, unit))).toBe(true);
    expect(valid(withDensity(6, unit))).toBe(false);
  });

  it('exports the value schema on its own', () => {
    expect(GPerMl.safeParse(1.03).success).toBe(true);
    expect(GPerMl.safeParse(0).success).toBe(false);
  });

  it('is a plain merge unit with a null default and no version bump (additive, §4.7)', () => {
    expect(customFoods.version).toBe(1);
    expect(customFoods.fieldNames).toContain('gPerMl');
    expect(customFoods.defaults['gPerMl']).toBeNull();
    expect(Object.keys(customFoods.writeGroups)).toHaveLength(0);
    expect(TABLES.customFoods).toBe(customFoods);
  });
});

describe('a customFoods record stored before gPerMl', () => {
  it(
    'reads as gPerMl null through applyDefaults and parseRecord, without stamping the default',
    () => {
      fc.assert(
        fc.property(recordArb('customFoods'), (fresh) => {
          const old = predating(fresh);
          expect(Object.hasOwn(old, 'gPerMl')).toBe(false);

          const read = applyDefaults<Json>('customFoods', old);
          expect(read['gPerMl']).toBeNull();

          const parsed = parseRecord('customFoods', old);
          if (!parsed.ok) throw parsed.error;
          if (parsed.newer) throw new Error('expected a current-version record');
          expect(parsed.record.gPerMl).toBeNull();
          expect(Object.hasOwn(parsed.record.fieldHlc, 'gPerMl')).toBe(false);
          expect(parsed.record.hlc).toBe(old.hlc);
          expect(Object.hasOwn(old, 'gPerMl')).toBe(false);
        }),
        { numRuns: 100 },
      );
    },
    SLOW_TEST_TIMEOUT_MS,
  );
});

describe('merge and canonical size treat gPerMl like any other field', () => {
  it('property: the side with the larger gPerMl HLC wins it, in either order, and size counts it', () => {
    fc.assert(
      fc.property(
        recordArb('customFoods', { deleted: false }),
        recordArb('customFoods', { deleted: false }),
        fc.tuple(hlcArb, hlcArb).filter(([x, y]) => x !== y),
        (left, right, [x, y]) => {
          const a = { ...left, fieldHlc: { ...left.fieldHlc, gPerMl: x } };
          const b = { ...right, id: left.id, fieldHlc: { ...right.fieldHlc, gPerMl: y } };
          const fixHlc = <R extends Envelope>(r: R): R => ({
            ...r,
            hlc: maxFieldHlc(r.fieldHlc) ?? r.hlc,
          });
          const [ra, rb] = [fixHlc(a), fixHlc(b)];
          const winner = x > y ? ra : rb;
          for (const merged of [merge('customFoods', ra, rb), merge('customFoods', rb, ra)]) {
            expect(canonicalJson((merged as Json)['gPerMl'])).toBe(canonicalJson(winner.gPerMl));
            expect(merged.fieldHlc['gPerMl']).toBe(x > y ? x : y);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('counts gPerMl in the canonical byte length like any number', () => {
    const fields = withDensity(null);
    const dense = withDensity(0.91);
    const delta = canonicalByteLength(dense) - canonicalByteLength(fields);
    expect(delta).toBe(utf8ByteLength('0.91') - utf8ByteLength('null'));
    expect(canonicalJson(dense)).toContain('"gPerMl":0.91');
  });
});
