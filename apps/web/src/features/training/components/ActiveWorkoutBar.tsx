/**
 * Floating ActiveWorkoutBar & RestTimerBar (B6a deliverable 6, `components.md` §4.6, ARCH §3.6).
 *
 * Mounted via `contributions.shellSlots` (`area: 'floating'`).
 * - Restores `meta.restTimer` on mount and ticks once per second (`endsAt - Date.now()`).
 * - Automatically clears an orphaned timer whose workout is no longer active.
 * - Announces ONLY at timer start, 10 s remaining, and completion (never every second).
 * - On completion: plays Web Audio chime (when `settings.training.sound` is on), fires switch
 *   haptic (when `settings.training.haptics` is on), and shows a visible completion banner.
 * - Hides on the active workout's own logger route while no rest timer runs and no completed banner shows.
 * - Displays `"Update installs after your workout"` while `useUpdateWaiting()` is true.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { CheckCircle2, Dumbbell, Timer } from 'lucide-react';
import { useMeta, useSettings } from '@/db';
import { formatDuration } from '@/lib/format';
import { useUpdateWaiting } from '@/lib/updateStatus';
import { Button } from '@/ui/Button';
import { announcePolite } from '@/ui/Toast';
import { TRAINING_COPY } from '../copy';
import { useActiveWorkouts } from '../data';
import {
  adjustRestTimer,
  clearRestTimer,
  playRestCompleteTone,
  remainingRestSeconds,
  triggerRestHaptic,
} from '../logger/restTimer';

export function ActiveWorkoutBar() {
  const activeWorkouts = useActiveWorkouts();
  const restTimer = useMeta('restTimer');
  const settings = useSettings();
  const updateWaiting = useUpdateWaiting();
  const location = useLocation();
  const navigate = useNavigate();

  const activeWorkout = activeWorkouts?.[0] ?? null;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [completedBanner, setCompletedBanner] = useState(false);

  const announcedStartRef = useRef<number | null>(null);
  const announcedTenRef = useRef<string | null>(null);
  const completedKeyRef = useRef<number | null>(null);
  const prevRemainingRef = useRef<number | null>(null);

  // Clear orphaned rest timer if its workout is no longer active.
  useEffect(() => {
    if (!restTimer || activeWorkouts === undefined) return;
    const stillActive = activeWorkouts.some((w) => w.id === restTimer.workoutId);
    if (!stillActive) {
      void clearRestTimer();
    }
  }, [activeWorkouts, restTimer]);

  // 1-second tick while either a workout or rest timer is active, plus immediate sync on visibilitychange.
  useEffect(() => {
    if (!activeWorkout && !restTimer) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [activeWorkout, restTimer]);

  const remainingSec = restTimer ? remainingRestSeconds(restTimer, nowMs) : 0;

  // Announcements & completion side-effects (ONLY on start, 10s left, and completion).
  useEffect(() => {
    if (!restTimer) {
      prevRemainingRef.current = null;
      return;
    }

    // Start announcement once per startedAt while timer still has time left.
    if (announcedStartRef.current !== restTimer.startedAt && remainingSec > 0) {
      announcedStartRef.current = restTimer.startedAt;
      announcePolite(
        `Rest timer started for ${formatDuration(restTimer.durationSec, 'countdown')}`,
      );
    }

    // 10 seconds remaining announcement once per (startedAt, endsAt) when crossing or landing <= 10s.
    const tenKey = `${String(restTimer.startedAt)}:${String(restTimer.endsAt)}`;
    const prev = prevRemainingRef.current;
    if (
      remainingSec > 0 &&
      remainingSec <= 10 &&
      announcedTenRef.current !== tenKey &&
      (prev === null || prev > 10)
    ) {
      announcedTenRef.current = tenKey;
      announcePolite('10 seconds remaining');
    }
    prevRemainingRef.current = remainingSec;

    // Completion handling once per startedAt.
    if (remainingSec <= 0 && completedKeyRef.current !== restTimer.startedAt) {
      completedKeyRef.current = restTimer.startedAt;
      if (settings.training.sound) playRestCompleteTone();
      if (settings.training.haptics) triggerRestHaptic();
      announcePolite('Rest complete');
      setCompletedBanner(true);
      void clearRestTimer();
    }
  }, [restTimer, remainingSec, settings.training.haptics, settings.training.sound]);

  // Auto-dismiss visible "Rest complete" banner after 4 s.
  useEffect(() => {
    if (!completedBanner) return;
    const id = window.setTimeout(() => {
      setCompletedBanner(false);
    }, 4000);
    return () => {
      window.clearTimeout(id);
    };
  }, [completedBanner]);

  if (!activeWorkout && !restTimer && !completedBanner) {
    return null;
  }

  const onLoggerRoute =
    activeWorkout !== null && location.pathname === `/train/workout/${activeWorkout.id}`;

  // The logger's sticky header / KPI strip already shows the active workout, so its own route hides the
  // floating bar at every width until a rest timer runs or the completion banner shows.
  if (onLoggerRoute && !(restTimer && remainingSec > 0) && !completedBanner) {
    return null;
  }

  const elapsedSec = activeWorkout
    ? Math.max(0, Math.floor((nowMs - activeWorkout.startedAt) / 1000))
    : 0;

  const progressPct =
    restTimer && restTimer.durationSec > 0
      ? Math.max(0, Math.min(100, (remainingSec / restTimer.durationSec) * 100))
      : 0;

  const goToWorkout = () => {
    if (!activeWorkout) return;
    void navigate({ href: `/train/workout/${activeWorkout.id}` });
  };

  return (
    <div
      role="region"
      aria-label="Active workout and rest timer"
      data-ui="card"
      className="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-line-control bg-surface-overlay shadow-[var(--shadow-md)]"
    >
      {restTimer && remainingSec > 0 ? (
        <div
          data-ui="progress-track"
          role="progressbar"
          aria-label="Rest timer progress"
          aria-valuemin={0}
          aria-valuemax={restTimer.durationSec}
          aria-valuenow={remainingSec}
          className="h-[3px] w-full bg-surface-sunken"
        >
          <div
            data-ui="progress-fill"
            className="h-full bg-accent motion-safe:transition-[width] duration-[var(--duration-normal)]"
            style={{ width: `${progressPct.toFixed(1)}%` }}
          />
        </div>
      ) : null}

      {completedBanner ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 bg-success-soft px-3 py-2 text-[length:var(--text-sm)] font-semibold text-success-text"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Rest complete
          </span>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              setCompletedBanner(false);
            }}
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        {restTimer && remainingSec > 0 ? (
          <>
            {/* LG-1: at large text the -15s / +15s / Skip buttons wrap onto a full row of their own (they ran out of the
                bar at 200% text). On the logger the countdown keeps its own width (min-w-min), so it is never squeezed
                under them. */}
            <div
              className={`flex flex-1 items-center gap-2 ${!onLoggerRoute && activeWorkout ? 'min-w-0' : 'min-w-min'}`}
            >
              {!onLoggerRoute && activeWorkout ? (
                <button
                  type="button"
                  onClick={goToWorkout}
                  className="inline-flex min-h-[44px] min-w-0 items-center gap-2 rounded-[8px] px-1 text-left text-[length:var(--text-sm)] font-semibold text-fg hover:text-accent-text cursor-pointer"
                >
                  <Timer className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{activeWorkout.name || 'Workout'}</span>
                    {updateWaiting ? (
                      <span className="truncate text-[length:var(--text-xs)] font-normal text-fg-muted">
                        {TRAINING_COPY.updateAfterWorkout}
                      </span>
                    ) : null}
                  </span>
                </button>
              ) : (
                <div className="flex min-w-0 flex-col">
                  <span className="inline-flex items-center gap-1.5 text-[length:var(--text-xl)] font-bold tabular-nums text-fg">
                    <Timer className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                    <span data-testid="rest-countdown">
                      {formatDuration(remainingSec, 'countdown')}
                    </span>
                  </span>
                  <span className="text-[length:var(--text-xs)] text-fg-muted">
                    {updateWaiting
                      ? TRAINING_COPY.updateAfterWorkout
                      : TRAINING_COPY.restAlertsOpenOnly}
                  </span>
                </div>
              )}
            </div>

            {!onLoggerRoute && activeWorkout ? (
              <span
                data-testid="rest-countdown"
                className="text-[length:var(--text-lg)] font-bold tabular-nums text-fg"
              >
                {formatDuration(remainingSec, 'countdown')}
              </span>
            ) : null}

            <div className="flex grow flex-wrap items-center justify-end gap-1">
              {onLoggerRoute ? (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="−15s — Subtract 15 seconds from rest timer"
                  onPress={() => {
                    void adjustRestTimer(-15);
                  }}
                >
                  −15s
                </Button>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                aria-label="+15s — Add 15 seconds to rest timer"
                onPress={() => {
                  void adjustRestTimer(15);
                }}
              >
                +15s
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => {
                  void clearRestTimer();
                }}
              >
                Skip
              </Button>
            </div>
          </>
        ) : activeWorkout ? (
          <>
            {/* LG-1: an 8rem basis (it grows with the text size) lets Resume wrap below the title at large text
                instead of squeezing the title to one letter; at 100% text both stay on one row. */}
            <button
              type="button"
              onClick={goToWorkout}
              className="flex min-h-[44px] min-w-0 flex-[1_1_8rem] items-center gap-2.5 rounded-[8px] px-1 text-left cursor-pointer hover:text-accent-text"
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent motion-safe:animate-pulse"
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[length:var(--text-sm)] font-semibold tabular-nums text-fg">
                  {activeWorkout.name || 'Workout'} · {formatDuration(elapsedSec, 'elapsed')}
                </span>
                {updateWaiting ? (
                  <span className="text-[length:var(--text-xs)] text-fg-muted">
                    {TRAINING_COPY.updateAfterWorkout}
                  </span>
                ) : null}
              </span>
            </button>
            {!onLoggerRoute ? (
              <Button
                variant="primary"
                size="sm"
                leadingIcon={<Dumbbell className="h-4 w-4" />}
                onPress={goToWorkout}
              >
                Resume
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
