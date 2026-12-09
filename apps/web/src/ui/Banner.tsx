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

function BannerIcon({ variant }: { readonly variant: BannerVariant }) {
  switch (variant) {
    case 'warning':
      return <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
    case 'danger':
      return <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
    case 'readonly':
      return <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
    case 'info':
    case 'wellbeing':
      return <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />;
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
  const baseClass = [
    'flex flex-col items-start gap-2 rounded-[var(--radius-md)] border border-line-subtle',
    'border-l-[3px] px-4 py-3 min-[360px]:flex-row min-[360px]:gap-3',
    VARIANT_STYLES[variant],
    className,
  ]
    .filter(Boolean)
    .join(' ');
  const dismissButton = onDismiss ? (
    <IconButton
      aria-label="Dismiss notice"
      onPress={onDismiss}
      className="-my-1 -mr-2 min-[360px]:order-3"
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </IconButton>
  ) : null;

  return (
    <div role={role} data-ui="banner" className={baseClass}>
      {dismissButton ? (
        <div className="flex w-full items-center justify-between min-[360px]:contents">
          <BannerIcon variant={variant} />
          {dismissButton}
        </div>
      ) : (
        <BannerIcon variant={variant} />
      )}
      {/* Q3-1s-15 & Q3F-1s nit 5: stack icon below 360 px to recover width so common words wrap at spaces. */}
      <div
        data-ui="banner-body"
        className="flex w-full min-w-0 flex-1 flex-col gap-2 break-words min-[360px]:order-2 min-[360px]:w-auto"
      >
        {title ? <p className="m-0 text-[length:var(--text-base)] font-semibold">{title}</p> : null}
        <div className="text-[length:var(--text-sm)] leading-relaxed">{children}</div>
        {actions ? <div className="flex flex-wrap items-center gap-2 pt-0.5">{actions}</div> : null}
      </div>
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
