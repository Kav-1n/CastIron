import type { ChangeEvent, ReactNode } from 'react';
import {
  CheckboxButton,
  CheckboxField,
  SwitchButton,
  SwitchField,
  type CheckboxFieldProps,
  type SwitchFieldProps,
} from 'react-aria-components';
import { Check } from 'lucide-react';

export interface SwitchProps extends Omit<SwitchFieldProps, 'className' | 'children'> {
  readonly children: ReactNode;
  readonly description?: string;
  readonly className?: string;
}

export function Switch({ children, description, className = '', ...rest }: SwitchProps) {
  return (
    <SwitchField {...rest} className={className}>
      <SwitchButton className="group flex min-h-[44px] w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 cursor-pointer select-none data-[disabled]:cursor-not-allowed">
        {({ isSelected }) => (
          <>
            <span className="flex min-w-0 flex-[1_1_11rem] flex-col text-left">
              <span className="text-[length:var(--text-base)] font-medium text-fg hyphens-auto break-words group-data-[disabled]:text-fg-disabled">
                {children}
              </span>
              {description ? (
                <span className="text-[length:var(--text-sm)] text-fg-muted hyphens-auto break-words group-data-[disabled]:text-fg-disabled">
                  {description}
                </span>
              ) : null}
            </span>
            <span
              data-ui="switch"
              data-selected={isSelected ? '' : undefined}
              className="relative ml-auto inline-flex h-[28px] w-[48px] shrink-0 items-center rounded-[var(--radius-full)] border border-line-control bg-surface-sunken p-[3px] motion-safe:transition-colors duration-[var(--duration-fast)] group-data-[selected]:border-accent group-data-[selected]:bg-accent group-data-[disabled]:border-line-subtle group-data-[disabled]:bg-surface-sunken"
            >
              <span
                className={`h-[20px] w-[20px] rounded-[var(--radius-full)] shadow-[var(--shadow-sm)] motion-safe:transition-[transform,background-color] duration-[var(--duration-fast)] group-data-[disabled]:bg-fg-disabled ${isSelected ? 'translate-x-[20px] bg-fg-on-accent' : 'translate-x-0 bg-fg-muted'}`}
              />
            </span>
          </>
        )}
      </SwitchButton>
    </SwitchField>
  );
}

export interface CheckboxProps extends Omit<CheckboxFieldProps, 'className' | 'children'> {
  readonly children: ReactNode;
  readonly className?: string;
}

export function Checkbox({ children, className = '', ...rest }: CheckboxProps) {
  return (
    <CheckboxField {...rest} className={className}>
      <CheckboxButton className="group inline-flex min-h-[44px] min-w-[44px] items-center gap-3 cursor-pointer select-none data-[disabled]:cursor-not-allowed">
        {({ isSelected, isIndeterminate }) => (
          <>
            <span
              data-ui="control"
              className={`inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[var(--radius-xs)] border motion-safe:transition-colors duration-[var(--duration-instant)] ${isSelected || isIndeterminate ? 'border-accent bg-accent text-fg-on-accent' : 'border-line-control bg-surface-raised text-transparent'} group-data-[disabled]:border-line-subtle group-data-[disabled]:bg-surface-sunken group-data-[disabled]:text-fg-disabled`}
            >
              <Check className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
            </span>
            <span className="text-[length:var(--text-base)] text-fg group-data-[disabled]:text-fg-disabled">
              {children}
            </span>
          </>
        )}
      </CheckboxButton>
    </CheckboxField>
  );
}

export interface SetCompleteSwitchProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly 'aria-label': string;
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * iOS Taptic Set-Complete Switch (D1 `components.md` §2.5, ADR-0001 §4):
 * Uses a native `<input type="checkbox" switch>` overlaid across the full 44×44 px `<label>`
 * so iOS 18+ fires native Taptic feedback while maintaining unified focus rings and forced-colors styling.
 */
export function SetCompleteSwitch({
  checked,
  onChange,
  'aria-label': ariaLabel,
  disabled = false,
  className = '',
}: SetCompleteSwitchProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.checked);
  };

  // HTML `switch` attribute is standard on WebKit/iOS 18+ but not yet in React's HTMLInputElement typings.
  const switchAttr = { switch: '' } as Record<string, string>;

  return (
    <label
      data-set-complete=""
      data-ui="control"
      data-selected={checked ? '' : undefined}
      className={`relative inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[8px] border motion-safe:transition-colors duration-[var(--duration-instant)] select-none ${disabled ? 'border-line-subtle bg-surface-sunken text-fg-disabled cursor-not-allowed' : checked ? 'border-success bg-success text-fg-on-status cursor-pointer' : 'border-line-control bg-surface-interactive text-fg-muted hover:bg-surface-interactive-hover cursor-pointer'} ${className}`.trim()}
    >
      <input
        type="checkbox"
        {...switchAttr}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={handleChange}
        className="absolute inset-0 m-0 h-[44px] w-[44px] cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <span aria-hidden="true" className="text-[length:var(--text-base)] font-bold leading-none">
        ✓
      </span>
    </label>
  );
}
