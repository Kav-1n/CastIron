import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeChannels, DEVICE_CHANNEL, subscribeDevice, type DeviceMessage } from './broadcast';
import {
  accountRenderedAfterWipe,
  resumeAfterLocalWipe,
  checkSessionEpoch,
  DEVICE_KEYS,
  onDeviceSessionDataRemoved,
  readBooleanStorage,
  readJsonStorage,
  readStorage,
  removeDeviceSessionData,
  removeStorage,
  SESSION_KEYS,
  startSessionEpochGuard,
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

  it('enumerates all ten device-local keys', () => {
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
      'castiron.dataEpoch',
    ]);
  });

  it('enumerates every castiron sessionStorage key', () => {
    expect(SESSION_KEYS).toEqual([
      'castiron.navStack.v1',
      'castiron.onboarding.draft',
      'castiron.signOutIntent',
      'castiron.dataEpoch.tab',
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

    for (const [index, key] of DEVICE_KEYS.entries()) {
      writeStorage(key, `v-${String(index)}`);
    }
    const localBefore = Object.fromEntries(
      DEVICE_KEYS.map((key) => [key, window.localStorage.getItem(key)]),
    );
    window.sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{"0":{"title":"B"}}}');

    const sender = new BroadcastChannel(DEVICE_CHANNEL);
    sender.postMessage({ type: 'sessionWipe', source: 'otherTab' });

    await vi.waitFor(() => {
      expect(owner).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 25));

    for (const key of SESSION_KEYS) expect(window.sessionStorage.getItem(key)).toBeNull();
    accountRenderedAfterWipe();
    resumeAfterLocalWipe();
    expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBeNull();
    // Receiving tab must not remove any device localStorage key or re-broadcast.
    const localAfter = Object.fromEntries(
      DEVICE_KEYS.map((key) => [key, window.localStorage.getItem(key)]),
    );
    expect(localAfter).toEqual(localBefore);
    expect(window.localStorage.length).toBe(DEVICE_KEYS.length);
    expect(echoes).toEqual([{ type: 'sessionWipe', source: 'otherTab' }]);

    sender.close();
    offSpy();
    offOwner();
  });

  it('re-subscribes to cross-tab wipes after the last owner unregisters and a new one registers', async () => {
    const first = vi.fn();
    const offFirst = onDeviceSessionDataRemoved(first);
    offFirst();

    const sender = new BroadcastChannel(DEVICE_CHANNEL);
    sender.postMessage({ type: 'sessionWipe', source: 'otherTab' });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(first).not.toHaveBeenCalled();

    const second = vi.fn();
    const offSecond = onDeviceSessionDataRemoved(second);
    window.sessionStorage.setItem('castiron.navStack.v1', '{"v":1,"entries":{"0":{"title":"D"}}}');

    sender.postMessage({ type: 'sessionWipe', source: 'otherTab' });
    await vi.waitFor(() => {
      expect(second).toHaveBeenCalledTimes(1);
    });
    for (const key of SESSION_KEYS) expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(first).not.toHaveBeenCalled();

    sender.close();
    offSecond();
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

  describe('data epoch (WIPE-EPOCH)', () => {
    const STACK = '{"v":1,"entries":{"0":{"title":"Secret squat"}}}';
    const DRAFT = '{"profile":{"weightKg":93.4}}';

    function seedSession(epoch: string | null): void {
      window.sessionStorage.setItem('castiron.navStack.v1', STACK);
      window.sessionStorage.setItem('castiron.onboarding.draft', DRAFT);
      window.sessionStorage.setItem('castiron.signOutIntent', '1');
      if (epoch !== null) window.sessionStorage.setItem('castiron.dataEpoch.tab', epoch);
    }

    function sessionData(): (string | null)[] {
      return ['castiron.navStack.v1', 'castiron.onboarding.draft', 'castiron.signOutIntent'].map(
        (key) => window.sessionStorage.getItem(key),
      );
    }

    function pageshow(persisted: boolean): void {
      const event = new Event('pageshow');
      Object.defineProperty(event, 'persisted', { value: persisted });
      window.dispatchEvent(event);
    }

    it('keeps the session data on a load with the epoch it was written under (plain reload)', () => {
      const owner = vi.fn();
      const offOwner = onDeviceSessionDataRemoved(owner);
      writeStorage('castiron.dataEpoch', 'e1');
      seedSession('e1');

      expect(checkSessionEpoch(true)).toBe(false);

      expect(sessionData()).toEqual([STACK, DRAFT, '1']);
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe('e1');
      expect(readStorage('castiron.dataEpoch')).toBe('e1');
      expect(owner).not.toHaveBeenCalled();
      offOwner();
    });

    it('drops the session data when the device epoch is missing (data removed) and starts a new epoch', () => {
      const owner = vi.fn();
      const offOwner = onDeviceSessionDataRemoved(owner);
      seedSession('e1');

      expect(checkSessionEpoch(true)).toBe(true);

      expect(owner).toHaveBeenCalledTimes(1);
      expect(sessionData()).toEqual([null, null, null]);
      const made = readStorage('castiron.dataEpoch');
      expect(made).toMatch(/^t[0-9a-z]+$/);
      expect(made).not.toBe('e1');
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe(made);
      // The next load of the same tab keeps what it writes from now on.
      seedSession(made);
      expect(checkSessionEpoch(true)).toBe(false);
      expect(sessionData()).toEqual([STACK, DRAFT, '1']);
      offOwner();
    });

    it('drops the session data when it was written under a different epoch (data removed, another tab loaded)', () => {
      writeStorage('castiron.dataEpoch', 'e2');
      seedSession('e1');

      expect(checkSessionEpoch(true)).toBe(true);

      expect(sessionData()).toEqual([null, null, null]);
      expect(readStorage('castiron.dataEpoch')).toBe('e2');
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe('e2');
    });

    it('drops session data written by a build without the epoch, once (first load after the update)', () => {
      seedSession(null);
      expect(checkSessionEpoch(true)).toBe(true);
      expect(sessionData()).toEqual([null, null, null]);
      const made = readStorage('castiron.dataEpoch');
      expect(made).not.toBeNull();

      // Another tab of the old build loads after this one made the epoch: also dropped once.
      window.sessionStorage.clear();
      seedSession(null);
      expect(checkSessionEpoch(true)).toBe(true);
      expect(sessionData()).toEqual([null, null, null]);
      expect(readStorage('castiron.dataEpoch')).toBe(made);
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe(made);
    });

    it('a new tab adopts the existing epoch and keeps nothing in localStorage beyond it', () => {
      writeStorage('castiron.dataEpoch', 'e1');
      checkSessionEpoch(true);
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe('e1');
      expect(window.localStorage.length).toBe(1);
    });

    it('a back/forward cache restore after a removal runs the owners and leaves localStorage empty', () => {
      startSessionEpochGuard();
      const epoch = readStorage('castiron.dataEpoch');
      expect(epoch).not.toBeNull();
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe(epoch);
      seedSession(epoch);
      const owner = vi.fn();
      const offOwner = onDeviceSessionDataRemoved(owner);

      // A restore with no removal in between, and a first load's pageshow, keep everything.
      pageshow(true);
      pageshow(false);
      expect(owner).not.toHaveBeenCalled();
      expect(sessionData()).toEqual([STACK, DRAFT, '1']);

      // Another tab removes the device's data while this page sits in the cache (no message reaches it).
      for (const key of DEVICE_KEYS) removeStorage(key);
      pageshow(true);

      expect(owner).toHaveBeenCalledTimes(1);
      expect(sessionData()).toEqual([null, null, null]);
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBeNull();
      // A restore does not make an epoch: localStorage stays empty until a page load (SEC-15).
      expect(window.localStorage.length).toBe(0);
      offOwner();
    });

    it('a back/forward cache restore adopts the epoch another tab made after the removal', () => {
      startSessionEpochGuard();
      seedSession(readStorage('castiron.dataEpoch'));
      writeStorage('castiron.dataEpoch', 'e9');
      pageshow(true);
      expect(sessionData()).toEqual([null, null, null]);
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBe('e9');
    });

    it('drops cached owners even if a newer document in this tab already adopted the new epoch', () => {
      startSessionEpochGuard();
      writeStorage('castiron.dataEpoch', 'new');
      seedSession('new');
      const owner = vi.fn();
      const off = onDeviceSessionDataRemoved(owner);
      pageshow(true);
      pageshow(true);
      expect(owner).toHaveBeenCalledTimes(1);
      expect(sessionData()).toEqual([STACK, DRAFT, '1']);
      off();
    });

    function localRemoval(): void {
      removeStorage('castiron.dataEpoch');
      removeDeviceSessionData();
      // The flow's own redirect cannot create an epoch.
      resumeAfterLocalWipe();
      accountRenderedAfterWipe();
      expect(localStorage.length).toBe(0);
      expect(sessionData()).toEqual([null, null, null]);
    }

    it('keeps only post-wipe answers through restore and reload, then drops them on a second local wipe', () => {
      startSessionEpochGuard();
      seedSession(readStorage('castiron.dataEpoch'));
      localRemoval();
      sessionStorage.setItem('castiron.navStack.v1', 'sign-out pages');
      resumeAfterLocalWipe();
      expect(sessionData()).toEqual([null, null, null]);
      const epoch = readStorage('castiron.dataEpoch');
      expect(epoch).toBeTruthy();
      expect(sessionStorage.getItem('castiron.dataEpoch.tab')).toBe(epoch);
      seedSession(null);
      pageshow(true);
      expect(sessionData()).toEqual([STACK, DRAFT, '1']);
      startSessionEpochGuard();
      expect(sessionData()).toEqual([STACK, DRAFT, '1']);
      localRemoval();
      resumeAfterLocalWipe();
      expect(readStorage('castiron.dataEpoch')).not.toBe(epoch);
      expect(sessionData()).toEqual([null, null, null]);
    });

    it('adopts an intervening boot and forgets answers after a missed remote wipe', () => {
      startSessionEpochGuard();
      localRemoval();
      writeStorage('castiron.dataEpoch', 'another');
      resumeAfterLocalWipe();
      expect(readStorage('castiron.dataEpoch')).toBe('another');
      expect(sessionStorage.getItem('castiron.dataEpoch.tab')).toBe('another');
      seedSession(null);
      // Away while another tab wipes. No broadcast arrives.
      removeStorage('castiron.dataEpoch');
      pageshow(true);
      expect(sessionData()).toEqual([null, null, null]);
      expect(localStorage.length).toBe(0);
    });

    it.each(['localStorage', 'sessionStorage'] as const)(
      'fails closed if %s cannot store the post-wipe epoch',
      (name) => {
        startSessionEpochGuard();
        localRemoval();
        const allowed = name === 'localStorage' ? sessionStorage : localStorage;
        const original = allowed.setItem.bind(allowed);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
          this: Storage,
          key: string,
          value: string,
        ) {
          if (this === window[name]) throw new Error('blocked');
          original(key, value);
        });
        resumeAfterLocalWipe();
        vi.restoreAllMocks();
        seedSession(null);
        startSessionEpochGuard();
        expect(sessionData()).toEqual([null, null, null]);
      },
    );

    it('restores visibility even if a cached document owner throws', () => {
      startSessionEpochGuard();
      const error = new Error('owner failed');
      const off = onDeviceSessionDataRemoved(() => {
        throw error;
      });
      const handle = (event: ErrorEvent) => {
        if (event.error === error) event.preventDefault();
      };
      window.addEventListener('error', handle);
      try {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        expect(document.documentElement.style.opacity).toBe('0');
        removeStorage('castiron.dataEpoch');
        pageshow(true);
        expect(document.documentElement.style.opacity).toBe('');
      } finally {
        off();
        window.removeEventListener('error', handle);
        document.documentElement.style.opacity = '';
      }
    });

    it('a removal in this tab drops the tab epoch with the rest of the session data', () => {
      writeStorage('castiron.dataEpoch', 'e1');
      seedSession('e1');
      removeDeviceSessionData();
      expect(window.sessionStorage.getItem('castiron.dataEpoch.tab')).toBeNull();
    });
  });
});
