import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClientVersion, resetClientVersionForTests } from '../version.ts';
import {
  benchmarkKdfStep,
  createAccountStep,
  signInMergeStep,
  signOutRemoveDataStep,
} from './e2eSync.ts';

const api = vi.hoisted(() => ({
  benchmarkKdf: vi.fn(),
  createAccount: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  stopSync: vi.fn(),
}));

vi.mock('../index.ts', () => api);

describe('sync/testing/e2eSync', () => {
  afterEach(() => {
    resetClientVersionForTests();
  });

  it('creates an account with the given version and stops the engine afterwards', async () => {
    api.createAccount.mockResolvedValue({ ok: true, recoveryKey: 'KEY' });
    api.stopSync.mockResolvedValue(undefined);
    const result = await createAccountStep('1.2.3', 'lifter', 'pass phrase', 'Phone');
    expect(result).toEqual({ ok: true, recoveryKey: 'KEY' });
    expect(api.createAccount).toHaveBeenCalledWith('lifter', 'pass phrase', 'Phone');
    expect(getClientVersion()).toBe('1.2.3');
    expect(api.stopSync).toHaveBeenCalledTimes(1);
  });

  it('signs in answering Merge and keeping photos', async () => {
    api.signIn.mockResolvedValue({ ok: true });
    api.stopSync.mockResolvedValue(undefined);
    expect(await signInMergeStep('1.2.3', 'lifter', 'pass phrase', 'Laptop')).toEqual({
      ok: true,
    });
    const choices = api.signIn.mock.calls[0]?.[3] as {
      chooseData: () => string;
      keepPhotos: () => boolean;
    };
    expect(choices.chooseData()).toBe('merge');
    expect(choices.keepPhotos()).toBe(true);
  });

  it('signs out removing data, and stops the engine even when the step throws', async () => {
    api.signOut.mockResolvedValue({ ok: true, serverSignedOut: true });
    api.stopSync.mockResolvedValue(undefined);
    expect(await signOutRemoveDataStep('1.2.3')).toEqual({ ok: true, serverSignedOut: true });
    expect(api.signOut).toHaveBeenCalledWith({ removeData: true });

    api.signOut.mockRejectedValue(new Error('boom'));
    await expect(signOutRemoveDataStep('1.2.3')).rejects.toThrow('boom');
    expect(api.stopSync).toHaveBeenCalledTimes(2);
  });

  it('runs the Argon2id benchmark and returns its milliseconds', async () => {
    api.benchmarkKdf.mockResolvedValue(812);
    api.stopSync.mockResolvedValue(undefined);
    expect(await benchmarkKdfStep('1.2.3')).toBe(812);
    expect(api.benchmarkKdf).toHaveBeenCalledWith();
    expect(getClientVersion()).toBe('1.2.3');
    expect(api.stopSync).toHaveBeenCalledTimes(1);
  });
});
