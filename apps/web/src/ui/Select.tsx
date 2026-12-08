import {
  Button as AriaButton,
  ComboBox as AriaComboBox,
  FieldError,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  Text,
  type Key,
} from 'react-aria-components';
import { AlertCircle, Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string = string> {
  readonly id: T;
  readonly label: string;
  readonly description?: string;
}

export interface SelectProps<T extends string = string> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly placeholder?: string;
  readonly options: readonly SelectOption<T>[];
  readonly selectedKey?: T | null;
  readonly defaultSelectedKey?: T;
  readonly onSelectionChange?: (key: T) => void;
  readonly isDisabled?: boolean;
  readonly isRequired?: boolean;
  readonly className?: string;
}

export function Select<T extends string = string>({
  label,
  description,
  errorMessage,
  placeholder = 'Select an option',
  options,
  selectedKey,
  defaultSelectedKey,
  onSelectionChange,
  isDisabled = false,
  isRequired = false,
  className = '',
}: SelectProps<T>) {
  const invalid = Boolean(errorMessage);
  const handleSelection = (key: Key | null) => {
    if (typeof key === 'string' && onSelectionChange) {
      onSelectionChange(key as T);
    }
  };

  return (
    <AriaSelect
      {...(selectedKey !== undefined ? { value: selectedKey } : {})}
      {...(defaultSelectedKey !== undefined ? { defaultValue: defaultSelectedKey } : {})}
      onChange={handleSelection}
      isDisabled={isDisabled}
      isRequired={isRequired}
      isInvalid={invalid}
      placeholder={placeholder}
      className={`flex flex-col gap-1.5 ${className}`.trim()}
    >
      <Label className="text-[length:var(--text-sm)] font-medium text-fg">{label}</Label>
      {description ? (
        <Text slot="description" className="text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </Text>
      ) : null}
      <AriaButton
        data-ui="control"
        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[8px] border bg-surface-raised px-3 text-left text-[length:var(--text-base)] text-fg motion-safe:transition-colors duration-[var(--duration-fast)] cursor-pointer ${invalid ? 'border-2 border-danger' : 'border-line-control hover:border-line-strong'} data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed`}
      >
        <SelectValue className="truncate data-[placeholder]:text-fg-tertiary" />
        <ChevronDown className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
      </AriaButton>
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
      <Popover
        offset={6}
        className="z-[var(--z-sheet)] w-[var(--trigger-width)] max-h-72 overflow-auto rounded-[var(--radius-md)] border border-line bg-surface-overlay p-1 shadow-[var(--shadow-lg)]"
      >
        <ListBox items={options} className="outline-none">
          {(item) => (
            <ListBoxItem
              id={item.id}
              textValue={item.label}
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive-hover data-[selected]:bg-surface-selected data-[selected]:font-semibold data-[selected]:text-accent-text"
            >
              {({ isSelected }) => (
                <>
                  <span className="flex flex-col">
                    <span>{item.label}</span>
                    {item.description ? (
                      <span className="text-[length:var(--text-xs)] text-fg-muted">
                        {item.description}
                      </span>
                    ) : null}
                  </span>
                  {isSelected ? (
                    <Check className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  ) : null}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}

export interface ComboBoxProps<T extends string = string> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly placeholder?: string;
  readonly options: readonly SelectOption<T>[];
  readonly selectedKey?: T | null;
  readonly onSelectionChange?: (key: T | null) => void;
  readonly inputValue?: string;
  readonly onInputChange?: (value: string) => void;
  readonly isDisabled?: boolean;
  readonly className?: string;
}

export function ComboBox<T extends string = string>({
  label,
  description,
  errorMessage,
  placeholder = 'Search or select',
  options,
  selectedKey,
  onSelectionChange,
  inputValue,
  onInputChange,
  isDisabled = false,
  className = '',
}: ComboBoxProps<T>) {
  const invalid = Boolean(errorMessage);
  const handleSelection = (key: Key | null) => {
    if (!onSelectionChange) return;
    onSelectionChange(typeof key === 'string' ? (key as T) : null);
  };

  return (
    <AriaComboBox
      defaultItems={options}
      {...(selectedKey !== undefined ? { value: selectedKey } : {})}
      onChange={handleSelection}
      {...(inputValue !== undefined ? { inputValue } : {})}
      {...(onInputChange ? { onInputChange } : {})}
      isDisabled={isDisabled}
      isInvalid={invalid}
      className={`flex flex-col gap-1.5 ${className}`.trim()}
    >
      <Label className="text-[length:var(--text-sm)] font-medium text-fg">{label}</Label>
      {description ? (
        <Text slot="description" className="text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </Text>
      ) : null}
      <div className="relative flex items-center">
        <Input
          placeholder={placeholder}
          className={`min-h-[44px] w-full rounded-[8px] border bg-surface-raised py-2 pr-11 pl-3 text-[length:var(--text-base)] text-fg placeholder:text-fg-tertiary motion-safe:transition-colors duration-[var(--duration-fast)] ${invalid ? 'border-2 border-danger' : 'border-line-control hover:border-line-strong'} data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled`}
        />
        <AriaButton
          aria-label={`Open ${label} options`}
          className="absolute right-0 inline-flex h-[44px] w-[44px] items-center justify-center rounded-[8px] text-fg-muted hover:text-fg cursor-pointer"
        >
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </AriaButton>
      </div>
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
      <Popover
        offset={6}
        className="z-[var(--z-sheet)] w-[var(--trigger-width)] max-h-72 overflow-auto rounded-[var(--radius-md)] border border-line bg-surface-overlay p-1 shadow-[var(--shadow-lg)]"
      >
        <ListBox<SelectOption<T>> className="outline-none">
          {(item) => (
            <ListBoxItem
              id={item.id}
              textValue={item.label}
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive-hover data-[selected]:bg-surface-selected data-[selected]:font-semibold data-[selected]:text-accent-text"
            >
              {({ isSelected }) => (
                <>
                  <span>{item.label}</span>
                  {isSelected ? (
                    <Check className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                  ) : null}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaComboBox>
  );
}
