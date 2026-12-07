import { describe, expect, it } from 'vitest';
import {
  TARGET_BAND,
  bucketHeat,
  freshnessBucket,
  inTargetBand,
  volumeBucket,
} from './buckets';

describe('volumeBucket', () => {
  it.each([
    [0, 0],
    [0.5, 1],
    [5.5, 1],
    [5.6, 2],
    [6, 2],
    [10, 2],
    [10.5, 3],
    [20, 3],
    [20.5, 4],
    [60, 4],
  ] as const)('puts %s sets in bucket %s', (sets, bucket) => {
    expect(volumeBucket(sets)).toBe(bucket);
  });

  it('treats negative and not-a-number totals as untrained', () => {
    expect(volumeBucket(-1)).toBe(0);
    expect(volumeBucket(Number.NaN)).toBe(0);
  });

  it('puts every half-set total in exactly one bucket, never decreasing', () => {
    let last = 0;
    for (let sets = 0; sets <= 40; sets += 0.5) {
      const bucket = volumeBucket(sets);
      expect(bucket).toBeGreaterThanOrEqual(last);
      last = bucket;
    }
  });
});

describe('target band', () => {
  it('marks 6 to 20 inclusive', () => {
    expect(TARGET_BAND).toEqual({ from: 6, to: 20 });
    expect(inTargetBand(5.5)).toBe(false);
    expect(inTargetBand(6)).toBe(true);
    expect(inTargetBand(20)).toBe(true);
    expect(inTargetBand(20.5)).toBe(false);
  });
});

describe('bucketHeat', () => {
  it('lands each bucket in the map tier of the same index', () => {
    const tier = (heat: number) => (heat < 0.25 ? 0 : heat < 0.5 ? 1 : heat < 0.75 ? 2 : 3);
    expect(bucketHeat(0)).toBe(0);
    expect(tier(bucketHeat(1))).toBe(0);
    expect(tier(bucketHeat(2))).toBe(1);
    expect(tier(bucketHeat(3))).toBe(2);
    expect(tier(bucketHeat(4))).toBe(3);
  });
});

describe('freshnessBucket', () => {
  it('is hotter the more fatigued the muscle', () => {
    expect(freshnessBucket(100)).toBe(0);
    expect(freshnessBucket(99.6)).toBe(0);
    expect(freshnessBucket(90)).toBe(1);
    expect(freshnessBucket(75)).toBe(1);
    expect(freshnessBucket(60)).toBe(2);
    expect(freshnessBucket(30)).toBe(3);
    expect(freshnessBucket(10)).toBe(4);
  });
});
