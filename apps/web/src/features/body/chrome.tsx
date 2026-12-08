import { Component, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { ErrorState } from '@/ui/Feedback';

interface BoundaryProps {
  readonly children: ReactNode;
  /** What failed, for the title: "Body" or "Photos". */
  readonly area: string;
}

interface BoundaryState {
  readonly failed: boolean;
  readonly attempt: number;
}

/**
 * Catches a failed live query (an IndexedDB read that rejects throws during render) and shows the shared error
 * state with a retry, instead of a blank screen. Nothing is written to the console: the user-facing state is
 * the report.
 */
export class BodyErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { failed: true };
  }

  private retry = () => {
    this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));
  };

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="p-4 lg:p-6">
          <ErrorState
            title={`${this.props.area} couldn't load`}
            description="Your data is still stored on this device. Try again."
            onRetry={this.retry}
          />
        </div>
      );
    }
    return <div key={this.state.attempt}>{this.props.children}</div>;
  }
}

export interface RouterLinkProps {
  readonly to: string;
  readonly className?: string;
  readonly children: ReactNode;
}

/** Router-aware anchor that keeps middle-click and Cmd/Ctrl-click (same approach as the shell's links). */
export function RouterLink({ to, className, children }: RouterLinkProps) {
  const navigate = useNavigate();
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    void navigate({ href: to });
  };
  return (
    <a href={to} onClick={onClick} className={className}>
      {children}
    </a>
  );
}

/** Class list that makes an anchor look like the shared secondary button (min 44 px high). */
export const LINK_BUTTON_CLASS =
  'inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border border-line-control px-4 text-[length:var(--text-base)] font-medium text-fg no-underline outline-none hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-focus';

/** Class list for an in-text link. */
export const TEXT_LINK_CLASS =
  'rounded-sm text-accent-text underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-focus';

/**
 * The button or link a press came from, so a sheet or dialog it opens can return focus to it on close. The press
 * target can be an icon or label inside the control, so walk up to the control itself.
 */
export function openerOf(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const control = target.closest('button, a, [role="button"]');
  return control instanceof HTMLElement ? control : target instanceof HTMLElement ? target : null;
}
