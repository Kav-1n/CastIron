/**
 * Rest timer helpers, superset rest rule, Web Audio completion chime, and iOS switch haptic
 * trigger (ARCHITECTURE §3.6, §19 #10, B6a deliverables 6 & 7).
 */
import type { RestClass, RestDefaults, WorkoutExercise } from '@castiron/core/schema';
import { restSeconds } from '@castiron/core/training';
import { getDb, getMeta, setMeta, type RestTimerMeta } from '@/db';

/** Computes remaining whole seconds from `endsAt - nowMs` (never negative). */
export function remainingRestSeconds(
  timer: RestTimerMeta | null | undefined,
  nowMs = Date.now(),
): number {
  if (!timer) return 0;
  return Math.max(0, Math.ceil((timer.endsAt - nowMs) / 1000));
}

/**
 * Resolves rest duration in seconds using core `restSeconds`:
 * slot `restSec` → `exercisePrefs.restSec` → `settings.restDefaults[restClass]`.
 */
export function resolveRestDurationSec(input: {
  readonly restClass: RestClass;
  readonly slotRestSec: number | null;
  readonly prefRestSec: number | null;
  readonly restDefaults: RestDefaults;
}): number {
  return restSeconds({
    restClass: input.restClass,
    exerciseOverrideSec: input.slotRestSec,
    preferenceSec: input.prefRestSec,
    defaults: input.restDefaults,
  });
}

/**
 * Superset rest rule (PRD TR-5, B6a deliverable 7):
 * - If the slot is not in a superset (`supersetGroup === null`), rest starts after completing a set.
 * - If the slot IS in a superset, rest starts ONLY after the **last** exercise slot in that
 *   superset group (in workout order), using that last exercise's rest duration.
 * - Also returns the next slot key in the round (for moving focus to the next exercise in the round).
 */
export function evaluateSupersetStep(
  exercises: readonly WorkoutExercise[],
  currentExerciseKey: string,
): {
  readonly shouldStartRest: boolean;
  readonly nextSlotInRoundKey: string | null;
  readonly groupSlotKeys: readonly string[];
} {
  const current = exercises.find((slot) => slot.key === currentExerciseKey);
  if (!current || current.supersetGroup === null) {
    return { shouldStartRest: true, nextSlotInRoundKey: null, groupSlotKeys: [] };
  }

  const groupSlots = exercises.filter((slot) => slot.supersetGroup === current.supersetGroup);
  const groupKeys = groupSlots.map((s) => s.key);
  const idx = groupKeys.indexOf(currentExerciseKey);

  if (idx < 0 || groupKeys.length <= 1) {
    return { shouldStartRest: true, nextSlotInRoundKey: null, groupSlotKeys: groupKeys };
  }

  const isLast = idx === groupKeys.length - 1;
  const nextKey = isLast ? (groupKeys[0] ?? null) : (groupKeys[idx + 1] ?? null);
  return {
    shouldStartRest: isLast,
    nextSlotInRoundKey: nextKey,
    groupSlotKeys: groupKeys,
  };
}

// ----------------------------------------------------------------------------------------------------------
// Persistence in `meta.restTimer` (local-only, survives reload)
// ----------------------------------------------------------------------------------------------------------

export async function startRestTimer(input: {
  readonly workoutId: string;
  readonly exerciseKey: string;
  readonly durationSec: number;
  readonly nowMs?: number;
}): Promise<RestTimerMeta | null> {
  if (!(input.durationSec > 0)) {
    await clearRestTimer();
    return null;
  }
  const now = input.nowMs ?? Date.now();
  const next: RestTimerMeta = {
    workoutId: input.workoutId,
    exerciseKey: input.exerciseKey,
    startedAt: now,
    endsAt: now + input.durationSec * 1000,
    durationSec: input.durationSec,
    pausedRemainingSec: null,
  };
  await setMeta(getDb(), 'restTimer', next);
  return next;
}

export async function adjustRestTimer(
  deltaSec: number,
  nowMs = Date.now(),
): Promise<RestTimerMeta | null> {
  const db = getDb();
  const current = await getMeta(db, 'restTimer');
  if (!current) return null;
  const nextEndsAt = current.endsAt + deltaSec * 1000;
  if (nextEndsAt <= nowMs) {
    await setMeta(db, 'restTimer', null);
    return null;
  }
  const nextDuration = Math.max(1, Math.round((nextEndsAt - current.startedAt) / 1000));
  const updated: RestTimerMeta = {
    ...current,
    endsAt: nextEndsAt,
    durationSec: Math.max(current.durationSec, nextDuration),
    pausedRemainingSec: null,
  };
  await setMeta(db, 'restTimer', updated);
  return updated;
}

export async function clearRestTimer(): Promise<void> {
  await setMeta(getDb(), 'restTimer', null);
}

// ----------------------------------------------------------------------------------------------------------
// Web Audio completion chime (unlocked inside ✓ tap handler; zero audio assets)
// ----------------------------------------------------------------------------------------------------------

let sharedAudioContext: AudioContext | null = null;

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * Creates or resumes the shared `AudioContext` synchronously inside a user gesture handler
 * (the ✓ set completion tap) so the later rest-complete tone is permitted on iOS Safari.
 */
export function unlockRestAudio(): void {
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return;
    if (sharedAudioContext === null || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new Ctor();
    }
    if (sharedAudioContext.state === 'suspended') {
      void sharedAudioContext.resume();
    }
  } catch {
    // AudioContext unavailable or blocked; completion banner still appears.
  }
}

/** Plays a short, calm two-note Web Audio chime on rest completion (no external asset). */
export function playRestCompleteTone(): void {
  try {
    const ctx = sharedAudioContext;
    if (!ctx || ctx.state === 'closed') return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [660, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.2);
    });
  } catch {
    // Ignore audio errors silently; visible banner always displays.
  }
}

/**
 * Triggers haptic feedback behind feature detection on rest completion (ARCH §3.6, §19 #10).
 * Uses `navigator.vibrate` where available, and falls back to toggling a hidden `<input type="checkbox" switch>`
 * label where WebKit supports the HTML `switch` attribute (real-iPhone behaviour is unverified per K5).
 */
export function triggerRestHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 30, 40]);
      return;
    }
    if (typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'checkbox';
    if (!('switch' in input)) return;
    input.setAttribute('switch', '');
    input.setAttribute('aria-hidden', 'true');
    input.tabIndex = -1;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    input.style.pointerEvents = 'none';
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.appendChild(input);
    document.body.appendChild(label);
    label.click();
    label.remove();
  } catch {
    // Feature unsupported; no-op.
  }
}

export function resetRestAudioForTests(): void {
  sharedAudioContext = null;
}
