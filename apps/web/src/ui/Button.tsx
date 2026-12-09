import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
} from 'react-aria-components/Button';
import { LoaderCircle } from 'lucide-react';
import { DISABLED_CLASSES } from './controlClasses';

let liveNode: HTMLDivElement | null = null;
let liveToken = 0;
let liveUsers = 0;

function ensureLiveRegion(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;
  if (!liveNode || !liveNode.isConnected) {
    liveNode = document.createElement('div');
    liveNode.dataset.ui = 'button-live-region';
    liveNode.setAttribute('role', 'status');
    liveNode.setAttribute('aria-live', 'polite');
    liveNode.setAttribute('aria-atomic', 'true');
    liveNode.className = 'sr-only';
    document.body.appendChild(liveNode);
  }
  return liveNode;
}

function releaseLiveRegion(): void {
  if (liveUsers <= 0 && liveNode?.isConnected) {
    liveNode.remove();
  }
}

function announceBusy(message: string): number {
  const token = ++liveToken;
  const node = ensureLiveRegion();
  if (node) {
    node.textContent = message;
  }
  return token;
}

function assignRef(ref: Ref<HTMLButtonElement> | undefined, node: HTMLButtonElement | null): void {
  if (typeof ref === 'function') {
    ref(node);
  } else if (ref) {
    Object.assign(ref, { current: node });
  }
}

/**
 * Handles `isPending` locally instead of forwarding it to React Aria's `Button`:
 * React Aria announces pending transitions through `@react-aria/live-announcer` using an
 * `aria-labelledby` `<div role="img">` pointing at the button's id; if the button unmounts
 * (navigating away or closing a modal) before the 7 s timeout, that orphaned `role="img"` has no
 * accessible name and triggers axe `role-img-alt` (K33).
 */
function usePendingButton(
  isPending: boolean | undefined,
  props: Omit<AriaButtonProps, 'className' | 'children'>,
  forwardedRef?: Ref<HTMLButtonElement>,
) {
  const tracksPending = isPending !== undefined;
  const pending = isPending === true;
  const localRef: RefObject<HTMLButtonElement | null> = useRef(null);
  const wasPending = useRef(pending);

  const mergedRef = useCallback(
    (node: HTMLButtonElement | null) => {
      localRef.current = node;
      assignRef(forwardedRef, node);
    },
    [forwardedRef],
  );

  // React Aria's `Button` strips `aria-busy` via `filterDOMProps` and overwrites `aria-disabled`
  // and `data-pending` from its own `isPending` prop. Keep them synced after every commit.
  const explicitDisabled = props['aria-disabled'];
  useLayoutEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (pending) {
      el.setAttribute('aria-busy', 'true');
      el.setAttribute('aria-disabled', 'true');
      el.setAttribute('data-pending', 'true');
    } else {
      el.removeAttribute('aria-busy');
      if (!explicitDisabled || explicitDisabled === 'false') el.removeAttribute('aria-disabled');
      el.removeAttribute('data-pending');
    }
  });

  // Keep the polite live region in the DOM before any press on buttons that track pending state
  // so screen readers register it before the first busy announcement (P2b review minor 4).
  useEffect(() => {
    if (!tracksPending) return undefined;
    liveUsers += 1;
    ensureLiveRegion();
    return () => {
      liveUsers = Math.max(0, liveUsers - 1);
      releaseLiveRegion();
    };
  }, [tracksPending]);

  useEffect(() => {
    const entered = !wasPending.current && pending;
    wasPending.current = pending;
    if (!entered) return;
    const el = localRef.current;
    const label = el?.getAttribute('aria-label')?.trim() || el?.textContent.trim() || '';
    const token = announceBusy(label ? `${label} — working` : 'Working');
    return () => {
      if (token === liveToken && liveNode) liveNode.textContent = '';
    };
  }, [pending]);

  if (!pending) {
    return { ref: mergedRef, ariaProps: props };
  }

  const pendingProps: Omit<AriaButtonProps, 'className' | 'children' | 'isPending'> = {
    ...props,
    'aria-disabled': true,
    ...(props.type === 'submit' ? { type: 'button' as const } : {}),
  };
  delete pendingProps.onPress;
  delete pendingProps.onPressStart;
  delete pendingProps.onPressEnd;
  delete pendingProps.onPressChange;
  delete pendingProps.onPressUp;
  delete pendingProps.onClick;

  return { ref: mergedRef, ariaProps: pendingProps };
}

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

// Fixed px vertical padding + tighter button leading keep 1-line buttons at their base
// height at 200% text (TR-3, K81) while giving wrapped labels clear inner margin (Q3-4-17).
const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
  sm: 'min-h-[44px] min-w-[44px] px-3 py-[4px] leading-[1.2] text-[length:var(--text-sm)]',
  md: 'min-h-[44px] min-w-[44px] px-4 py-[5px] leading-[1.2] text-[length:var(--text-base)]',
  lg: 'min-h-[50px] min-w-[44px] px-5 py-[8px] leading-[1.2] text-[length:var(--text-base)]',
};

const BASE_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-[8px] font-semibold motion-safe:transition-colors duration-[var(--duration-instant)] cursor-pointer select-none motion-safe:data-[pressed]:scale-[0.985]';

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'children'> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly leadingIcon?: ReactNode;
  readonly trailingIcon?: ReactNode;
  readonly fullWidth?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  fullWidth = false,
  isPending,
  className = '',
  children,
  ref,
  ...rest
}: ButtonProps) {
  const pending = isPending === true;
  const { ref: mergedRef, ariaProps } = usePendingButton(isPending, rest, ref);

  return (
    <AriaButton
      {...ariaProps}
      ref={mergedRef}
      data-ui="control"
      className={`${BASE_BUTTON} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${DISABLED_CLASSES} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
    >
      {pending ? (
        <LoaderCircle className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      ) : leadingIcon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {leadingIcon}
        </span>
      ) : null}
      <span>{children}</span>
      {trailingIcon && !pending ? (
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
  readonly ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  variant = 'ghost',
  isPending,
  className = '',
  children,
  ref,
  ...rest
}: IconButtonProps) {
  const { ref: mergedRef, ariaProps } = usePendingButton(isPending, rest, ref);

  return (
    <AriaButton
      {...ariaProps}
      ref={mergedRef}
      data-ui="control"
      className={`inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[8px] motion-safe:transition-colors duration-[var(--duration-instant)] cursor-pointer select-none motion-safe:data-[pressed]:scale-[0.97] ${ICON_VARIANT_CLASSES[variant]} ${DISABLED_CLASSES} ${className}`.trim()}
    >
      {children}
    </AriaButton>
  );
}
