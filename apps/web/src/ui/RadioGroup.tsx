import type { ReactNode } from 'react';
import {
  FieldError,
  Label,
  RadioButton,
  RadioField,
  RadioGroup as AriaRadioGroup,
  Text,
  ToggleButton as AriaToggleButton,
  ToggleButtonGroup,
  type Key,
  type RadioFieldProps,
  type RadioGroupProps as AriaRadioGroupProps,
} from 'react-aria-components';
import { AlertCircle } from 'lucide-react';

export interface RadioGroupProps extends Omit<AriaRadioGroupProps, 'className' | 'children'> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export function RadioGroup({
  label,
  description,
  errorMessage,
  isInvalid,
  className = '',
  children,
  ...rest
}: RadioGroupProps) {
  const invalid = isInvalid ?? Boolean(errorMessage);
  return (
    <AriaRadioGroup
      {...rest}
      isInvalid={invalid}
      className={`flex flex-col gap-2 ${className}`.trim()}
    >
      <Label className="text-[length:var(--text-sm)] font-medium text-fg">{label}</Label>
      {description ? (
        <Text slot="description" className="text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </Text>
      ) : null}
      <div className="flex flex-col gap-1.5">{children}</div>
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
    </AriaRadioGroup>
  );
}

export interface RadioProps extends Omit<RadioFieldProps, 'className' | 'children'> {
  readonly children: ReactNode;
  readonly description?: string;
  readonly className?: string;
}

export function Radio({ children, description, className = '', ...rest }: RadioProps) {
  return (
    <RadioField {...rest} className={className}>
      <RadioButton className="group flex min-h-[44px] w-full items-start gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-3 transition-colors duration-[var(--duration-fast)] cursor-pointer hover:border-line-control data-[selected]:border-accent data-[selected]:bg-surface-selected data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:cursor-not-allowed">
        {({ isSelected }) => (
          <>
            <span
              data-ui="control"
              className={`mt-0.5 inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[var(--radius-full)] border-2 ${isSelected ? 'border-accent' : 'border-line-control'} group-data-[disabled]:border-line-subtle`}
            >
              {isSelected ? (
                <span className="h-[10px] w-[10px] rounded-[var(--radius-full)] bg-accent" />
              ) : null}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-[length:var(--text-base)] font-medium text-fg group-data-[disabled]:text-fg-disabled">
                {children}
              </span>
              {description ? (
                <span className="text-[length:var(--text-sm)] text-fg-muted group-data-[disabled]:text-fg-disabled">
                  {description}
                </span>
              ) : null}
            </span>
          </>
        )}
      </RadioButton>
    </RadioField>
  );
}

export interface SegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

export interface SegmentedControlProps<T extends string = string> {
  readonly 'aria-label': string;
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
}

export function SegmentedControl<T extends string = string>({
  'aria-label': ariaLabel,
  options,
  value,
  onChange,
  isDisabled = false,
  className = '',
}: SegmentedControlProps<T>) {
  const handleSelectionChange = (keys: Set<Key>) => {
    const first = keys.values().next().value;
    if (typeof first === 'string') {
      onChange(first as T);
    }
  };

  return (
    <ToggleButtonGroup
      aria-label={ariaLabel}
      selectionMode="single"
      disallowEmptySelection
      isDisabled={isDisabled}
      selectedKeys={new Set([value])}
      onSelectionChange={handleSelectionChange}
      className={`inline-flex max-w-full flex-wrap items-center gap-1 rounded-[var(--radius-md)] bg-surface-sunken p-1 ${className}`.trim()}
    >
      {options.map((opt) => (
        <AriaToggleButton
          key={opt.value}
          id={opt.value}
          data-ui="segmented-item"
          className="inline-flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center rounded-[var(--radius-sm)] px-3 text-[length:var(--text-sm)] font-medium text-fg-muted transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:text-fg data-[selected]:bg-surface-raised data-[selected]:font-semibold data-[selected]:text-fg data-[selected]:shadow-[var(--shadow-sm)] data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed"
        >
          {opt.label}
        </AriaToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
