import { describe, expect, it } from 'vitest';
import { CHECKIN_GOLDEN_VECTORS } from './checkin-golden.fixture.ts';
import { proposeCheckIn } from './index.ts';

describe('proposeCheckIn pre-fix golden vectors (aa63a1b)', () => {
  it.each(CHECKIN_GOLDEN_VECTORS.map(({ id, input, expected }) => [id, input, expected] as const))(
    '[TG-3] matches the pre-fix output for golden vector %s',
    (_id, input, expected) => {
      expect(proposeCheckIn(input)).toEqual(expected);
    },
  );
});
