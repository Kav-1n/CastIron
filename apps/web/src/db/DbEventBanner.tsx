/**
 * The banners for the database's `blocked` and `versionchange` events (ARCHITECTURE §3.2). `main.tsx` renders it
 * above the shell, and alone while `boot()` waits for a blocked open, so the message shows before the first render.
 *
 * The data layer never reloads by itself: `versionchange` offers a Reload button and waits for the user.
 */
import { useDbEvent } from './dbEvents.ts';

const BAR =
  'fixed inset-x-0 top-0 z-50 flex flex-wrap items-center justify-center gap-3 border-b border-line-subtle ' +
  'bg-surface-raised px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-center ' +
  'text-[length:var(--text-sm)] font-medium text-fg shadow-[var(--shadow-sm)]';

const BUTTON =
  'inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-md)] bg-accent px-4 ' +
  'text-[length:var(--text-sm)] font-semibold text-fg-on-accent transition-colors hover:bg-accent-hover ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export const BLOCKED_MESSAGE = 'Close other Castiron windows to finish updating.';
export const UPGRADED_MESSAGE = 'Castiron was updated in another window. Reload to keep working.';
export const DELETED_MESSAGE =
  'Your data on this device was erased in another window. Reload to continue.';

export interface DbEventBannerProps {
  /** Called by the Reload button. Defaults to reloading the page. */
  readonly onReload?: () => void;
}

function reloadPage(): void {
  window.location.reload();
}

export function DbEventBanner({ onReload = reloadPage }: DbEventBannerProps) {
  const event = useDbEvent();
  if (event === null || event.type === 'ready') return null;
  if (event.type === 'blocked') {
    return (
      <section aria-label="Update status" className={BAR}>
        <p role="status" className="m-0">
          {BLOCKED_MESSAGE}
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Update status" className={BAR}>
      <p role="alert" className="m-0">
        {event.deleted ? DELETED_MESSAGE : UPGRADED_MESSAGE}
      </p>
      <button type="button" className={BUTTON} onClick={onReload}>
        Reload
      </button>
    </section>
  );
}
