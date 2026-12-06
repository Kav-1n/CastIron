import type { ReactNode } from 'react';
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from 'react-aria-components/Button';
import {
  ToggleButton as AriaToggleButton,
  type ToggleButtonProps as AriaToggleButtonProps,
} from 'react-aria-components/ToggleButton';
import { LoaderCircle } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
  primary:
    'bg-accent text-fg-on-accent border border-transparent hover:bg-accent-hover data-[pressed]:bg-accent-pressed',
  secondary:
    'bg-surface-interactive text-fg border border-line-control hover:bg-surface-interactive-hover data-[pressed]:bg-surface-interactive-pressed',
  ghost:
    'bg-transparent text-fg border border-transparent hover:bg-surface-interactive data-[pressed]:bg-surface-interactive-pressed',
  danger:
    'bg-danger text-fg-on-status border border-transparent hover:brightness-95 data-[pressed]:brightness-90',
  soft: 'bg-accent-soft text-accent-text border border-transparent hover:brightness-95 data-[pressed]:brightness-90',
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: 'min-h-[44px] min-w-[44px] px-3 text-[length:var(--text-sm)]',
  md: 'min-h-[44px] min-w-[44px] px-4 text-[length:var(--text-base)]',
  lg: 'min-h-[50px] min-w-[44px] px-5 text-[length:var(--text-base)]',
};

const DISABLED_CLASSES =
  'data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:border-line-subtle data-[disabled]:cursor-not-allowed';

const BASE_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-md)] font-semibold transition-colors duration-[var(--duration-instant)] cursor-pointer select-none data-[pressed]:scale-[0.985]';

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'children'> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly leadingIcon?: ReactNode;
  readonly trailingIcon?: ReactNode;
  readonly fullWidth?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  fullWidth = false,
  isPending = false,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <AriaButton
      {...rest}
      isPending={isPending}
      aria-busy={isPending || undefined}
      data-ui="control"
      className={`${BASE_BUTTON} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${DISABLED_CLASSES} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
    >
      {isPending ? (
        <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : leadingIcon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {leadingIcon}
        </span>
      ) : null}
      <span>{children}</span>
      {trailingIcon && !isPending ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {trailingIcon}
        </span>
      ) : null}
    </AriaButton>
  );
}

export type IconButtonVariant = 'ghost' | 'secondary' | 'tinted';

const ICON_VARIANT_CLASSES: Readonly<Record<IconButtonVariant, string>> = {
  ghost:
    'bg-transparent text-fg border border-transparent hover:bg-surface-interactive data-[pressed]:bg-surface-interactive-pressed',
  secondary:
    'bg-surface-interactive text-fg border border-line-control hover:bg-surface-interactive-hover data-[pressed]:bg-surface-interactive-pressed',
  tinted:
    'bg-accent-soft text-accent-text border border-transparent hover:brightness-95 data-[pressed]:brightness-90',
};

export interface IconButtonProps extends Omit<AriaButtonProps, 'className' | 'aria-label'> {
  readonly 'aria-label': string;
  readonly variant?: IconButtonVariant;
  readonly className?: string;
  readonly children: ReactNode;
}

export function IconButton({
  variant = 'ghost',
  className = '',
  children,
  ...rest
}: IconButtonProps) {
  return (
    <AriaButton
      {...rest}
      data-ui="control"
      className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-[var(--duration-instant)] cursor-pointer select-none data-[pressed]:scale-[0.97] ${ICON_VARIANT_CLASSES[variant]} ${DISABLED_CLASSES} ${className}`.trim()}
    >
      {children}
    </AriaButton>
  );
}

export interface ToggleButtonProps extends Omit<AriaToggleButtonProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function ToggleButton({ className = '', children, ...rest }: ToggleButtonProps) {
  return (
    <AriaToggleButton
      {...rest}
      data-ui="control"
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-3 font-medium text-fg transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:bg-surface-interactive-hover data-[selected]:border-accent data-[selected]:bg-accent-soft data-[selected]:text-accent-text data-[selected]:font-semibold ${DISABLED_CLASSES} ${className}`.trim()}
    >
      {children}
    </AriaToggleButton>
  );
}
