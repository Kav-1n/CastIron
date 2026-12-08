import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';

export interface PageHeaderBackLink {
  readonly to: string;
  readonly label: string;
  /** Accessible name when `showLabel` is false (defaults to `label`). */
  readonly ariaLabel?: string;
  /** Render visible text beside the chevron (default false: icon-only 44×44 link). */
  readonly showLabel?: boolean;
  /** Hide the back link at desktop width (`>= 1024px`) where the sidebar handles navigation. */
  readonly hideOnDesktop?: boolean;
}

export interface PageHeaderProps {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly backLink?: PageHeaderBackLink;
  /** Up to two header actions (buttons, links, or status controls). */
  readonly actions?: ReactNode;
  /** Optional secondary bar rendered inside the header beneath the title row (e.g. DateStrip, SectionNav). */
  readonly below?: ReactNode;
  /** Optional attributes forwarded to the `<h1>` element (e.g. `tabIndex`, `data-*`). */
  readonly headingProps?: Omit<ComponentPropsWithoutRef<'h1'>, 'className' | 'children'> &
    Readonly<Record<`data-${string}`, string | boolean | undefined>>;
  /** Stick to the top of `<main>` with surface background, bottom hairline, and safe-area top padding. */
  readonly sticky?: boolean;
  /**
   * `'inline'` (default): title and actions sit on one row and wrap cleanly when space is tight.
   * `'stacked-mobile'`: below 1024 px, actions sit in a dedicated row under the title so changing
   * status pills on the left never shift a trailing action button on the right.
   */
  readonly actionsLayout?: 'inline' | 'stacked-mobile';
  readonly className?: string;
}

const STICKY_CLASSES =
  'sticky top-0 z-[var(--z-sticky)] border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4';

/**
 * Shared page header (`UI-refresh` A2).
 * Renders a single `<h1>` that wraps rather than truncates, an optional subtitle, an optional
 * 44×44 back link with an accessible name, and up to two actions.
 */
export function PageHeader({
  title,
  subtitle,
  backLink,
  actions,
  below,
  headingProps,
  sticky = false,
  actionsLayout = 'inline',
  className = '',
}: PageHeaderProps) {
  const layoutClass =
    actionsLayout === 'stacked-mobile'
      ? 'flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-3'
      : 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2';

  const actionsClass =
    actionsLayout === 'stacked-mobile'
      ? 'flex min-w-0 flex-wrap items-center justify-between gap-2 lg:justify-end'
      : 'flex max-w-full flex-wrap items-center gap-2';

  return (
    <header
      className={`${sticky ? STICKY_CLASSES : ''} ${below ? 'flex flex-col gap-2.5' : ''} ${className}`.trim()}
    >
      <div className={layoutClass}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {backLink ? (
            <Link
              to={backLink.to}
              aria-label={backLink.ariaLabel ?? (backLink.showLabel ? undefined : backLink.label)}
              className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[8px] text-[length:var(--text-sm)] font-medium text-fg-muted no-underline motion-safe:transition-colors duration-[var(--duration-fast)] hover:bg-surface-interactive-hover hover:text-fg ${backLink.showLabel ? 'px-2.5' : ''} ${backLink.hideOnDesktop ? 'lg:hidden' : ''}`.trim()}
            >
              <ChevronLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
              {backLink.showLabel ? <span>{backLink.label}</span> : null}
            </Link>
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              {...headingProps}
              className="m-0 min-w-0 text-[length:var(--text-xl)] font-bold leading-tight tracking-[var(--tracking-tight)] text-fg outline-none [overflow-wrap:anywhere] lg:text-[length:var(--text-2xl)]"
            >
              {title}
            </h1>
            {subtitle ? (
              <p className="m-0 min-w-0 text-[length:var(--text-sm)] text-fg-muted">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {actions ? <div className={actionsClass}>{actions}</div> : null}
      </div>
      {below}
    </header>
  );
}
