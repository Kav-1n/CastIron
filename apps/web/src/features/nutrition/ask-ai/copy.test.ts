import { describe, expect, it } from 'vitest';
import { reviewReadyAnnouncement } from './copy';

describe('reviewReadyAnnouncement', () => {
  it('says "1 food ready to add" for one food and "foods" for the rest', () => {
    expect(reviewReadyAnnouncement(1, 1)).toBe('1 food ready to add');
    expect(reviewReadyAnnouncement(4, 4)).toBe('4 foods ready to add');
  });

  it('counts the lines that need a fix when some are not ready', () => {
    expect(reviewReadyAnnouncement(3, 4)).toBe('3 of 4 foods ready. 1 needs a fix.');
    expect(reviewReadyAnnouncement(0, 1)).toBe('0 of 1 food ready. 1 needs a fix.');
    expect(reviewReadyAnnouncement(2, 4)).toBe('2 of 4 foods ready. 2 need a fix.');
  });
});
