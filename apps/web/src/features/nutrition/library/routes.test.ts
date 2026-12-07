import { describe, expect, it } from 'vitest';
import { isLibraryId, isUuid } from './routes';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('isLibraryId / isUuid', () => {
  it('accepts new and a UUID only', () => {
    expect(isLibraryId('new')).toBe(true);
    expect(isLibraryId(UUID)).toBe(true);
    expect(isLibraryId(UUID.toUpperCase())).toBe(true);
    expect(isUuid('new')).toBe(false);
  });

  it.each([
    '',
    'NEW',
    'newer',
    'not-a-uuid',
    `${UUID}x`,
    `${UUID}/..`,
    '../x',
    '%2e%2e',
    7,
    null,
    undefined,
  ])('refuses %j', (value) => {
    expect(isLibraryId(value)).toBe(false);
  });
});
