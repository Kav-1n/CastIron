import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION } from './index.ts';

describe('sync protocol', () => {
  it('is version 1', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});
