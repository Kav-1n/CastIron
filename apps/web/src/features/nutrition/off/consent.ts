/**
 * The consent gate for Open Food Facts (ADR-0006 §3, K4): `settings.privacy.offLookups` is `'ask'` by default.
 * Nothing is requested from openfoodfacts.org unless it is `'allow'` or the user picks **Look up once** (this one
 * request, nothing stored) or **Always allow** (writes `'allow'`).
 */
import { put, type PutInput, type SettingsValue } from '@/db';
import { errorCode, log } from '@/lib/log';
import { pushToast } from '@/ui/Toast';

export type OffConsent = SettingsValue['privacy']['offLookups'];

export const OFF_SETTING_FAILED_MESSAGE = "Couldn't save that setting. Try again.";

/** What to do with an Open Food Facts request right now: go ahead, ask first, or never. */
export function offGate(consent: OffConsent): 'go' | 'ask' | 'never' {
  if (consent === 'allow') return 'go';
  if (consent === 'deny') return 'never';
  return 'ask';
}

/** Saves `offLookups: 'allow'` (one write). Resolves false after telling the user when the write fails. */
export async function allowOffLookups(settings: SettingsValue): Promise<boolean> {
  try {
    const next: SettingsValue = {
      ...settings,
      privacy: { ...settings.privacy, offLookups: 'allow' },
    };
    await put('settings', next as unknown as PutInput<'settings'>);
    return true;
  } catch (error) {
    pushToast({ message: OFF_SETTING_FAILED_MESSAGE, variant: 'error' });
    log('warn', 'nutrition', 'offConsent.failed', { error: errorCode(error) });
    return false;
  }
}
