import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeChannels, DEVICE_CHANNEL, subscribeDevice, type DeviceMessage } from './broadcast';
import {
  DEVICE_KEYS,
  onDeviceSessionDataRemoved,
  readBooleanStorage,
  readJsonStorage,
  readStorage,
  removeDeviceSessionData,
  removeStorage,
  SESSION_KEYS,
  subscribeDeviceKey,
  writeBooleanStorage,
  writeJsonStorage,
  writeStorage,
} from './storage';

describe('lib/storage', () => {
  afterEach(() => {
    closeChannels();
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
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

  it('broadcasts sessionWipe once per wipe and does not double-run local owners via self-echo', async () => {
    const owner = vi.fn();
    const offOwner = onDeviceSessionDataRemoved(owner);
    const seen: DeviceMessage[] = [];
    const offSpy = subscribeDevice((message) => {
      seen.push(message);
    });

    window.sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{"0":{"title":"A"}}}');
    window.sessionStorage.setItem('unrelated.key', 'kept');

    removeDeviceSessionData();

    await vi.waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    // Wait a tick to ensure no echo invokes the local owner a second time.
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(seen[0]?.type).toBe('sessionWipe');
    expect(typeof seen[0]?.source).toBe('string');
    expect(owner).toHaveBeenCalledTimes(1);
    for (const key of SESSION_KEYS) expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(window.sessionStorage.getItem('unrelated.key')).toBe('kept');

    offSpy();
    offOwner();
  });

  it('runs owners and removes session keys on a valid cross-tab wipe without re-sending or touching device keys', async () => {
    const owner = vi.fn();
    const offOwner = onDeviceSessionDataRemoved(owner);
    const echoes: DeviceMessage[] = [];
    const offSpy = subscribeDevice((message) => {
      echoes.push(message);
    });

    writeStorage('castiron.askAi.noticeSeen', '1');
    window.sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{"0":{"title":"B"}}}');

    const sender = new BroadcastChannel(DEVICE_CHANNEL);
    sender.postMessage({ type: 'sessionWipe', source: 'otherTab' });

    await vi.waitFor(() => {
      expect(owner).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 25));

    for (const key of SESSION_KEYS) expect(window.sessionStorage.getItem(key)).toBeNull();
    // Receiving tab must not remove device localStorage keys or re-broadcast.
    expect(readStorage('castiron.askAi.noticeSeen')).toBe('1');
    expect(echoes).toEqual([{ type: 'sessionWipe', source: 'otherTab' }]);

    sender.close();
    offSpy();
    offOwner();
  });

  it('ignores malformed messages on castiron-device', async () => {
    const owner = vi.fn();
    const offOwner = onDeviceSessionDataRemoved(owner);
    window.sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{"0":{"title":"C"}}}');

    const raw = new BroadcastChannel(DEVICE_CHANNEL);
    raw.postMessage(null);
    raw.postMessage('sessionWipe');
    raw.postMessage({ type: 'other' });
    raw.postMessage({ type: 'sessionWipe', source: 123 });
    raw.postMessage({ type: 'sessionWipe', source: 'bad space' });

    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(owner).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('castiron.navStack.v1')).toContain('C');

    raw.close();
    offOwner();
  });

  it('still clears local session data without BroadcastChannel', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const owner = vi.fn();
    const offOwner = onDeviceSessionDataRemoved(owner);
    window.sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{}}');

    expect(() => {
      removeDeviceSessionData();
    }).not.toThrow();

    expect(owner).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem('castiron.navStack.v1')).toBeNull();
    offOwner();
  });
});
