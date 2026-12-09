import { afterEach, describe, expect, it, vi } from 'vitest';
import { onDeviceSessionDataRemoved, SESSION_KEYS } from '@/lib/storage';
import { clearDeviceAfterWipe, resetDatabaseRemovedForTests } from './data';

afterEach(() => {
  sessionStorage.clear();
  resetDatabaseRemovedForTests();
});

describe('clearDeviceAfterWipe', () => {
  it("removes this tab's session keys and tells their in-memory owners (B16-CI-FIX item 2)", async () => {
    const owner = vi.fn(() => {
      // The owner sees the stored copy still there and may clear it itself.
      expect(sessionStorage.getItem('castiron.navStack.v1')).not.toBeNull();
    });
    const off = onDeviceSessionDataRemoved(owner);
    sessionStorage.setItem(
      'castiron.navStack.v1',
      '{"v":1,"entries":{"0":{"title":"Secret squat"}}}',
    );
    sessionStorage.setItem('other.key', 'kept');

    await clearDeviceAfterWipe();

    expect(owner).toHaveBeenCalledTimes(1);
    for (const key of SESSION_KEYS) expect(sessionStorage.getItem(key)).toBeNull();
    expect(sessionStorage.getItem('other.key')).toBe('kept');
    off();
  });

  it('removes a stored stack even when nothing in this tab owns it', async () => {
    sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{}}');
    await clearDeviceAfterWipe();
    expect(sessionStorage.getItem('castiron.navStack.v1')).toBeNull();
  });
});
