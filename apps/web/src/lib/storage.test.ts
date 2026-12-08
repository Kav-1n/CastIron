import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEVICE_KEYS,
  readBooleanStorage,
  readJsonStorage,
  readStorage,
  removeStorage,
  subscribeDeviceKey,
  writeBooleanStorage,
  writeJsonStorage,
  writeStorage,
} from './storage';

describe('lib/storage', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('enumerates all nine device-local keys', () => {
    expect(DEVICE_KEYS).toEqual([
      'castiron.today.cards',
      'castiron.shortcuts.enabled',
      'castiron.toast.persist',
      'castiron.lowIntake.snoozedUntil',
      'castiron.targetsSetup.dismissed',
      'castiron.install.dismissedUntil',
      'castiron.askAi.noticeSeen',
      'castiron.kitCheck.snoozedUntil',
      'castiron.theme',
    ]);
  });

  it('reads, writes, and removes strings safely', () => {
    expect(readStorage('castiron.lowIntake.snoozedUntil')).toBeNull();
    expect(writeStorage('castiron.lowIntake.snoozedUntil', '2026-12-20')).toBe(true);
    expect(readStorage('castiron.lowIntake.snoozedUntil')).toBe('2026-12-20');
    expect(removeStorage('castiron.lowIntake.snoozedUntil')).toBe(true);
    expect(readStorage('castiron.lowIntake.snoozedUntil')).toBeNull();
  });

  it('handles booleans and JSON with fallbacks on malformed values', () => {
    expect(readBooleanStorage('castiron.shortcuts.enabled', true)).toBe(true);
    writeBooleanStorage('castiron.shortcuts.enabled', false);
    expect(readBooleanStorage('castiron.shortcuts.enabled', true)).toBe(false);

    writeStorage('castiron.today.cards', '{not-valid-json');
    expect(readJsonStorage('castiron.today.cards', { order: [], hidden: [] })).toEqual({
      order: [],
      hidden: [],
    });

    writeJsonStorage('castiron.today.cards', { order: ['a', 'b'], hidden: ['b'] });
    expect(readJsonStorage('castiron.today.cards', { order: [], hidden: [] })).toEqual({
      order: ['a', 'b'],
      hidden: ['b'],
    });
  });

  it('swallows localStorage exceptions gracefully', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(readStorage('castiron.lowIntake.snoozedUntil')).toBeNull();
    expect(writeStorage('castiron.lowIntake.snoozedUntil', '2026-12-20')).toBe(false);
    expect(removeStorage('castiron.lowIntake.snoozedUntil')).toBe(false);
  });

  it('notifies subscribers on same-tab writes and cross-tab storage events', () => {
    const listener = vi.fn();
    const unsub = subscribeDeviceKey('castiron.toast.persist', listener);

    writeBooleanStorage('castiron.toast.persist', true);
    expect(listener).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new StorageEvent('storage', { key: 'castiron.toast.persist' }));
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(listener).toHaveBeenCalledTimes(3);

    unsub();
    writeBooleanStorage('castiron.toast.persist', false);
    expect(listener).toHaveBeenCalledTimes(3);
  });
});
