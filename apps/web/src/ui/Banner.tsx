import type { ReactNode } from 'react';
import { AlertTriangle, Info, Lock, ShieldAlert, X } from 'lucide-react';
import { Button, IconButton } from './Button';

export type BannerVariant = 'info' | 'warning' | 'danger' | 'readonly' | 'wellbeing';

const VARIANT_STYLES: Readonly<Record<BannerVariant, string>> = {
  info: 'border-l-info bg-info-soft text-info-text',
  warning: 'border-l-warning bg-warning-soft text-warning-text',
  danger: 'border-l-danger bg-danger-soft text-danger-text',
  readonly: 'border-l-line-strong bg-surface-sunken text-fg',
  wellbeing: 'border-l-line-control bg-surface-sunken text-fg',
};

function BannerIcon({
  variant,
  hasDismiss = false,
}: {
  readonly variant: BannerVariant;
  readonly hasDismiss?: boolean;
}) {
  const align = hasDismiss ? 'min-[360px]:mt-0.5 max-[359px]:self-center' : 'mt-0.5';
  const cls = `${align} h-5 w-5 shrink-0 [grid-area:icon]`;
  switch (variant) {
    case 'warning':
      return <AlertTriangle className={cls} aria-hidden="true" />;
    case 'danger':
      return <ShieldAlert className={cls} aria-hidden="true" />;
    case 'readonly':
      return <Lock className={cls} aria-hidden="true" />;
    case 'info':
    case 'wellbeing':
      return <Info className={cls} aria-hidden="true" />;
  }
}

export interface BannerProps {
  readonly variant?: BannerVariant;
  readonly title?: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
  readonly onDismiss?: () => void;
  readonly className?: string;
}

export function Banner({
  variant = 'info',
  title,
  children,
  actions,
  onDismiss,
  className = '',
}: BannerProps) {
  const role = variant === 'danger' ? 'alert' : 'status';
  // Q3-1s-15, Q3F-1s nit 5 & R-1: keep DOM order icon -> body -> dismiss for reading/focus order (WCAG 1.3.2/2.4.3),
  // using CSS grid areas to stack the icon above the body below 360 px and restore the 3-column row from 360 px.
  const layoutClass = onDismiss
    ? [
        'grid grid-cols-[auto_1fr_auto] items-start gap-x-3 gap-y-2',
        "[grid-template-areas:'icon_gap_dismiss'_'body_body_body']",
        "min-[360px]:[grid-template-areas:'icon_body_dismiss'] min-[360px]:gap-3",
      ].join(' ')
    : [
        'grid grid-cols-1 items-start gap-y-2',
        "[grid-template-areas:'icon'_'body']",
        "min-[360px]:grid-cols-[auto_1fr] min-[360px]:[grid-template-areas:'icon_body'] min-[360px]:gap-3",
      ].join(' ');
  const baseClass = [
    layoutClass,
    'rounded-[var(--radius-md)] border border-line-subtle border-l-[3px] px-4 py-3',
    VARIANT_STYLES[variant],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div role={role} data-ui="banner" className={baseClass}>
      <BannerIcon variant={variant} hasDismiss={Boolean(onDismiss)} />
      <div
        data-ui="banner-body"
        className="flex min-w-0 flex-col gap-2 break-words [grid-area:body]"
      >
        {title ? <p className="m-0 text-[length:var(--text-base)] font-semibold">{title}</p> : null}
        <div className="text-[length:var(--text-sm)] leading-relaxed">{children}</div>
        {actions ? <div className="flex flex-wrap items-center gap-2 pt-0.5">{actions}</div> : null}
      </div>
      {onDismiss ? (
        <IconButton
          aria-label="Dismiss notice"
          onPress={onDismiss}
          className="min-[360px]:-my-1 -mr-2 [grid-area:dismiss] max-[359px]:self-center"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      ) : null}
    </div>
  );
}

export interface ReadOnlyGuardProps {
  readonly isReadOnly: boolean;
  readonly onCheckUpdate?: () => void;
  readonly children: ReactNode;
}

/**
 * Wraps any synced record whose schema version exceeds this client's known version (ARCH §4.7).
 */
export function ReadOnlyGuard({ isReadOnly, onCheckUpdate, children }: ReadOnlyGuardProps) {
  if (!isReadOnly) return <>{children}</>;
  return (
    <div className="flex flex-col gap-3">
      <Banner
        variant="readonly"
        title="Update Castiron to edit this"
        actions={
          onCheckUpdate ? (
            <Button variant="secondary" size="sm" onPress={onCheckUpdate}>
              Check for update
            </Button>
          ) : undefined
        }
      >
        This item was saved by a newer version of Castiron.
      </Banner>
      <fieldset disabled className="m-0 border-0 p-0">
        {children}
      </fieldset>
    </div>
  );
}
