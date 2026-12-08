/**
 * The Adaptive Expenditure card's data. It reads through `readAdaptiveExpenditure` (not a live query: the read
 * fetches the cached daily nutrition, which may write the cache) and re-reads when the logged weights, the
 * profile or the logged food change. When B7c's `useTdee` is in integration this file is replaced by it.
 */
import { useEffect, useState } from 'react';
import { useByDayRange, useNutritionDaily, useSettings } from '@/db';
import { addDays, type Day } from '@/lib/dates';
import {
  ADAPTIVE_LOOKBACK_DAYS,
  readAdaptiveExpenditure,
  type AdaptiveExpenditure,
} from './adaptiveExpenditure';

export type AdaptiveState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly value: AdaptiveExpenditure };

export function useAdaptiveExpenditure(
  today: Day,
  enabled: boolean,
): AdaptiveState & { readonly retry: () => void } {
  const from = addDays(today, -ADAPTIVE_LOOKBACK_DAYS);
  const settings = useSettings();
  const metrics = useByDayRange('bodyMetrics', from, today);
  const nutrition = useNutritionDaily(from, today);
  const [state, setState] = useState<AdaptiveState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const profile = settings.profile;
  const nutritionValue = nutrition.value;
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    readAdaptiveExpenditure(today)
      .then((value) => {
        if (current) setState({ status: 'ready', value });
      })
      .catch(() => {
        if (current) setState({ status: 'error' });
      });
    return () => {
      current = false;
    };
  }, [enabled, today, profile, metrics, nutritionValue, attempt]);
  return {
    ...state,
    retry: () => {
      setState({ status: 'loading' });
      setAttempt((n) => n + 1);
    },
  };
}
