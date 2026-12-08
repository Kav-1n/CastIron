/** The refusal and save-failure lines of Accept, Keep current and "Accept balanced split" (one `role="alert"` each). */
import { SAVE_ERROR_COPY } from './copy';
import type { DecisionActions } from './useDecisionActions';

export function DecisionFeedback({
  actions,
}: {
  readonly actions: Pick<DecisionActions, 'unsafeLines' | 'saveFailed'>;
}) {
  return (
    <>
      {actions.unsafeLines.length > 0 ? (
        <ul
          role="alert"
          className="m-0 flex list-disc flex-col gap-1 pl-5 text-[length:var(--text-sm)] text-danger-text"
        >
          {actions.unsafeLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {actions.saveFailed ? (
        <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
          {SAVE_ERROR_COPY}
        </p>
      ) : null}
    </>
  );
}
