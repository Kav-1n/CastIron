import { useCallback, useEffect, useState } from 'react';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { getRecord, getSettings, getTargets, isReadOnlyRecord } from '@/db';
import { todayDay } from '@/lib/dates';
import { ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { buildCheckInInput } from './checkInInput';
import { TargetsEditor, type LoadedTargets } from './TargetsEditor';

async function loadTargets(today: string): Promise<LoadedTargets> {
  const [base, targets, settings, stored] = await Promise.all([
    buildCheckInInput(today),
    getTargets(),
    getSettings(),
    getRecord('targets', SINGLETON_IDS.targets),
  ]);
  return {
    base,
    targets,
    settings,
    // A record written by a newer Castiron is shown but never written back.
    readOnly: stored !== undefined && isReadOnlyRecord('targets', stored),
    hasTrendWeight: Number.isFinite(base.trendWeightKg),
    hasBodyFat: base.profile.bodyFatPct !== null && base.profile.bodyFatPct !== undefined,
  };
}

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly loaded: LoadedTargets; readonly today: string };

/** `/targets`: loads the stored data once, then hands it to the editor so the draft never starts from defaults. */
export function TargetsPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const today = todayDay();
    loadTargets(today).then(
      (loaded) => {
        if (!cancelled) setState({ status: 'ready', loaded, today });
      },
      () => {
        if (!cancelled) setState({ status: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 p-4 lg:p-6">
      <PageHeader
        title="Targets"
        backLink={{
          to: '/more',
          label: 'More',
          ariaLabel: 'Back to More',
          showLabel: true,
          hideOnDesktop: true,
        }}
      />
      {state.status === 'loading' ? <LoadingSkeleton lines={6} label="Loading targets" /> : null}
      {state.status === 'error' ? (
        <ErrorState
          title="Targets didn't load"
          description="Your data is safe on this device. Try again."
          onRetry={retry}
        />
      ) : null}
      {state.status === 'ready' ? (
        <TargetsEditor loaded={state.loaded} today={state.today} />
      ) : null}
    </div>
  );
}
