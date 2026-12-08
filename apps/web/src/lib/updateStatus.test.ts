import { createElement } from 'react';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUpdateWaiting as useUpdateWaitingFromBarrel } from './index';
import {
  getUpdateWaiting,
  registerUpdateChecker,
  requestUpdateCheck,
  resetUpdateWaitingForTests,
  setUpdateWaiting,
  subscribeUpdateWaiting,
  useUpdateWaiting,
} from './updateStatus';

function StatusProbe() {
  const waiting = useUpdateWaitingFromBarrel();
  return createElement('span', { 'data-testid': 'status' }, waiting ? 'waiting' : 'idle');
}

describe('lib/updateStatus', () => {
  beforeEach(() => {
    resetUpdateWaitingForTests();
  });

  it('defaults to false and notifies subscribers only when the value changes', () => {
    expect(getUpdateWaiting()).toBe(false);

    const listener = vi.fn();
    const unsubscribe = subscribeUpdateWaiting(listener);

    setUpdateWaiting(false);
    expect(listener).not.toHaveBeenCalled();

    setUpdateWaiting(true);
    expect(getUpdateWaiting()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    setUpdateWaiting(true);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setUpdateWaiting(false);
    expect(getUpdateWaiting()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('re-renders components subscribed via useUpdateWaiting (also exported from lib/index)', () => {
    expect(useUpdateWaitingFromBarrel).toBe(useUpdateWaiting);

    render(createElement(StatusProbe));
    expect(screen.getByTestId('status')).toHaveTextContent('idle');

    act(() => {
      setUpdateWaiting(true);
    });
    expect(screen.getByTestId('status')).toHaveTextContent('waiting');

    act(() => {
      setUpdateWaiting(false);
    });
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
  });

  it('resets state to false and clears all listeners on resetUpdateWaitingForTests', () => {
    const listener = vi.fn();
    subscribeUpdateWaiting(listener);

    setUpdateWaiting(true);
    expect(getUpdateWaiting()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    resetUpdateWaitingForTests();
    expect(getUpdateWaiting()).toBe(false);

    // Cleared listener must not fire on subsequent changes
    setUpdateWaiting(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('requestUpdateCheck reports unsupported while no checker is registered', async () => {
    expect(await requestUpdateCheck()).toBe('unsupported');
  });

  it('requestUpdateCheck runs the registered checker as a forced check and returns its outcome', async () => {
    const checker = vi.fn().mockResolvedValue('upToDate');
    registerUpdateChecker(checker);

    expect(await requestUpdateCheck()).toBe('upToDate');
    expect(checker).toHaveBeenCalledExactlyOnceWith({ force: true });

    checker.mockResolvedValue('offline');
    expect(await requestUpdateCheck()).toBe('offline');
  });

  it('requestUpdateCheck never rejects: a throwing checker gives failed', async () => {
    registerUpdateChecker(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await requestUpdateCheck()).toBe('failed');

    registerUpdateChecker(() => {
      throw new Error('sync throw');
    });
    expect(await requestUpdateCheck()).toBe('failed');
  });

  it('resetUpdateWaitingForTests unregisters the checker', async () => {
    registerUpdateChecker(() => Promise.resolve('waiting'));
    expect(await requestUpdateCheck()).toBe('waiting');

    resetUpdateWaitingForTests();
    expect(await requestUpdateCheck()).toBe('unsupported');
  });
});
