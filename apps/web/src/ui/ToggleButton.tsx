/**
 * A button that stays pressed (React Aria `ToggleButton`). It has its own module, apart from `Button.tsx`, because
 * the entry chunk imports `Button` (through `Feedback`): React Aria's toggle code (toggle groups, toolbar, focus
 * scope) then loads only with the screens that use it.
 */
import type { ReactNode } from 'react';
import {
  ToggleButton as AriaToggleButton,
  type ToggleButtonProps as AriaToggleButtonProps,
} from 'react-aria-components/ToggleButton';
import { DISABLED_CLASSES } from './controlClasses';

export interface ToggleButtonProps extends Omit<AriaToggleButtonProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function ToggleButton({ className = '', children, ...rest }: ToggleButtonProps) {
  return (
    <AriaToggleButton
      {...rest}
      data-ui="control"
      className={`inline-flex min-h-[44px] min-w-[44px] max-w-full items-center justify-center gap-2 rounded-[8px] border border-line-control bg-surface-interactive px-3 py-1 text-left font-medium text-fg whitespace-normal motion-safe:transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:bg-surface-interactive-hover data-[pressed]:bg-surface-interactive-pressed data-[selected]:border-accent data-[selected]:bg-accent-soft data-[selected]:text-accent-text data-[selected]:font-semibold ${DISABLED_CLASSES} ${className}`.trim()}
    >
      {children}
    </AriaToggleButton>
  );
}
