import { useEffect } from 'react';
import { useReadinessStart, type ReadinessStartRequest } from '../progression/useReadinessStart';

export interface ReadinessBridgeProps {
  readonly isBusy: boolean;
  readonly pending: ReadinessStartRequest | null;
  readonly onConsumed: () => void;
}

/**
 * Lazy host for `useReadinessStart` on `TrainingTodayCard` (K100). Mounted only when
 * `settings.training.readinessPrompt` is enabled (or a start request is queued), keeping the
 * Dialog/Sheet fallback chunk off cold `/today` visits when readiness prompts are off.
 */
export default function ReadinessBridge({ isBusy, pending, onConsumed }: ReadinessBridgeProps) {
  const { startWithReadiness, promptElement } = useReadinessStart({ isBusy });

  useEffect(() => {
    if (!pending) return;
    onConsumed();
    startWithReadiness(pending);
  }, [pending, onConsumed, startWithReadiness]);

  return <>{promptElement}</>;
}
