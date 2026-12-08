import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Link } from '@tanstack/react-router';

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
   * `'inline'` (default): when the header row is at least 42rem wide, title and actions share one row (the actions
   * wrap below a title that does not fit beside them). Narrower rows (phones, or large text) always give the actions
   * their own row under the title, so actions that render late (a status pill once data loads) never change the
   * header height after the first paint (K60 CLS).
   * `'stacked-mobile'`: below 1024 px, actions sit in a dedicated row under the title so changing
   * status pills on the left never shift a trailing action button on the right.
   */
  readonly actionsLayout?: 'inline' | 'stacked-mobile';
  readonly className?: string;
}

const STICKY =
  'sticky top-0 z-[var(--z-sticky)] border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4';
const BACK =
  'inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[var(--radius-sm)] text-[length:var(--text-sm)] font-medium text-fg-muted no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover hover:text-fg';

/**
 * Inline layout rule (K60 CLS). The row is a size container; below 42rem (Tailwind `@2xl`, in rem so it scales with
 * text size) the actions take a full row of their own, whatever they contain, so the line count never depends on
 * action content that arrives after the first paint. At 42rem and wider the actions sit beside the title when they
 * fit.
 */
const INLINE_ACTIONS_ROW = 'max-w-full basis-full @2xl:basis-auto';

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
  sticky,
  actionsLayout,
  className = '',
}: PageHeaderProps) {
  const stacked = actionsLayout === 'stacked-mobile';
  return (
    <header
      className={`${sticky ? STICKY : ''} ${below ? 'flex flex-col gap-2.5' : ''} ${className}`.trim()}
    >
      <div
        className={`flex min-w-0 justify-between ${stacked ? 'flex-col gap-2 lg:flex-row lg:items-center lg:gap-3' : '@container flex-wrap items-center gap-x-2 gap-y-2'}`}
      >
        <div
          className={`flex min-w-0 max-w-full flex-auto items-center gap-x-2 gap-y-1 ${backLink?.showLabel ? 'flex-wrap' : ''}`.trim()}
        >
          {backLink ? (
            <Link
              to={backLink.to}
              aria-label={backLink.ariaLabel ?? (backLink.showLabel ? undefined : backLink.label)}
              className={`${BACK} ${backLink.showLabel ? 'px-2.5' : ''} ${backLink.hideOnDesktop ? 'lg:hidden' : ''}`.trim()}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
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
        {actions ? (
          <div
            className={`flex flex-wrap items-center gap-2 ${stacked ? 'min-w-0 justify-between lg:justify-end' : INLINE_ACTIONS_ROW}`}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {below}
    </header>
  );
}
