import { useState, type ReactNode } from 'react';
import {
  Button as AriaButton,
  FieldError,
  Input,
  Label,
  SearchField,
  Text,
  TextArea,
  TextField as AriaTextField,
  type SearchFieldProps as AriaSearchFieldProps,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import { AlertCircle, Eye, EyeOff, Search, X } from 'lucide-react';

export interface TextFieldProps extends Omit<AriaTextFieldProps, 'className' | 'children'> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly placeholder?: string;
  readonly leadingIcon?: ReactNode;
  readonly trailingSuffix?: ReactNode;
  readonly className?: string;
}

export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  leadingIcon,
  trailingSuffix,
  type = 'text',
  isInvalid,
  className = '',
  ...rest
}: TextFieldProps) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === 'password';
  const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type;
  const invalid = isInvalid ?? Boolean(errorMessage);

  return (
    <AriaTextField
      {...rest}
      type={resolvedType}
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
        {leadingIcon ? (
          <span
            className="pointer-events-none absolute left-3 inline-flex text-fg-muted"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        ) : null}
        <Input
          {...(placeholder !== undefined ? { placeholder } : {})}
          className={`min-h-[44px] w-full rounded-[8px] border bg-surface-raised px-3 text-[length:var(--text-base)] text-fg placeholder:text-fg-tertiary motion-safe:transition-colors duration-[var(--duration-fast)] ${leadingIcon ? 'pl-10' : ''} ${isPassword || trailingSuffix ? 'pr-12' : ''} ${invalid ? 'border-2 border-danger' : 'border-line-control hover:border-line-strong'} data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed`}
        />
        {isPassword ? (
          <AriaButton
            type="button"
            aria-label={showPassword ? 'Hide passphrase' : 'Show passphrase'}
            onPress={() => {
              setShowPassword((prev) => !prev);
            }}
            className="absolute right-0 inline-flex h-[44px] w-[44px] items-center justify-center rounded-[8px] text-fg-muted hover:text-fg cursor-pointer"
          >
            {showPassword ? (
              <EyeOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Eye className="h-5 w-5" aria-hidden="true" />
            )}
          </AriaButton>
        ) : trailingSuffix ? (
          <span className="pointer-events-none absolute right-3 text-[length:var(--text-sm)] text-fg-muted">
            {trailingSuffix}
          </span>
        ) : null}
      </div>
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
    </AriaTextField>
  );
}

export interface TextAreaFieldProps extends Omit<AriaTextFieldProps, 'className' | 'children'> {
  readonly label: string;
  readonly description?: string;
  readonly errorMessage?: string;
  readonly placeholder?: string;
  readonly rows?: number;
  readonly className?: string;
}

export function TextAreaField({
  label,
  description,
  errorMessage,
  placeholder,
  rows = 3,
  isInvalid,
  className = '',
  ...rest
}: TextAreaFieldProps) {
  const invalid = isInvalid ?? Boolean(errorMessage);
  return (
    <AriaTextField
      {...rest}
      isInvalid={invalid}
      className={`flex flex-col gap-1.5 ${className}`.trim()}
    >
      <Label className="text-[length:var(--text-sm)] font-medium text-fg">{label}</Label>
      {description ? (
        <Text slot="description" className="text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </Text>
      ) : null}
      <TextArea
        rows={rows}
        {...(placeholder !== undefined ? { placeholder } : {})}
        className={`min-h-[88px] w-full rounded-[8px] border bg-surface-raised p-3 text-[length:var(--text-base)] text-fg placeholder:text-fg-tertiary motion-safe:transition-colors duration-[var(--duration-fast)] ${invalid ? 'border-2 border-danger' : 'border-line-control hover:border-line-strong'} data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed`}
      />
      <FieldError className="flex items-center gap-1.5 text-[length:var(--text-sm)] text-danger-text">
        {({ defaultChildren }) => (
          <>
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage ?? defaultChildren}</span>
          </>
        )}
      </FieldError>
    </AriaTextField>
  );
}

export interface SearchInputProps extends Omit<AriaSearchFieldProps, 'className' | 'children'> {
  readonly label?: string;
  readonly placeholder?: string;
  readonly className?: string;
}

export function SearchInput({
  label,
  placeholder = 'Search',
  className = '',
  'aria-label': ariaLabel,
  ...rest
}: SearchInputProps) {
  return (
    <SearchField
      {...rest}
      {...(label ? {} : { 'aria-label': ariaLabel ?? placeholder })}
      className={`group flex flex-col gap-1.5 ${className}`.trim()}
    >
      {label ? (
        <Label className="text-[length:var(--text-sm)] font-medium text-fg">{label}</Label>
      ) : null}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 h-4 w-4 text-fg-muted"
          aria-hidden="true"
        />
        <Input
          placeholder={placeholder}
          className="min-h-[44px] w-full rounded-[8px] border border-line-control bg-surface-raised py-2 pr-11 pl-9 text-[length:var(--text-base)] text-fg placeholder:text-fg-tertiary motion-safe:transition-colors duration-[var(--duration-fast)] hover:border-line-strong data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled [&::-webkit-search-cancel-button]:hidden"
        />
        <AriaButton
          aria-label="Clear search"
          className="absolute right-0 inline-flex h-[44px] w-[44px] items-center justify-center rounded-[8px] text-fg-muted hover:text-fg cursor-pointer group-data-[empty]:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </AriaButton>
      </div>
    </SearchField>
  );
}
