import { describe, expect, it } from 'vitest';
import { weightLengthStep } from './SetRow';

/** K80 (B16-TRAIN): long weights step the cell's font down so every digit shows; short ones keep the base size. */
describe('weightLengthStep', () => {
  it.each([
    ['', undefined],
    ['80', undefined],
    ['99.5', undefined],
    ['102.5', 'pad'],
    ['−22.5', 'pad'],
    ['1102.5', 'sm'],
    ['1002.5', 'sm'],
    ['1102.25', 'xs'],
    ['11022.25', '2xs'],
    ['110222.25', '2xs'],
  ] as const)('%s -> %s', (text, step) => {
    expect(weightLengthStep(text)).toBe(step);
  });
});
