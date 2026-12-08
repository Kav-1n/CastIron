import type { ReactNode } from 'react';
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type TabListProps as AriaTabListProps,
  type TabPanelProps as AriaTabPanelProps,
  type TabProps as AriaTabProps,
  type TabsProps as AriaTabsProps,
} from 'react-aria-components';

export interface TabsProps extends Omit<AriaTabsProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function Tabs({ className = '', children, ...rest }: TabsProps) {
  return (
    <AriaTabs {...rest} className={`flex flex-col gap-3 ${className}`.trim()}>
      {children}
    </AriaTabs>
  );
}

export interface TabListProps<T extends object> extends Omit<AriaTabListProps<T>, 'className'> {
  readonly className?: string;
}

export function TabList<T extends object>({ className = '', ...rest }: TabListProps<T>) {
  return (
    <AriaTabList
      {...rest}
      className={`flex items-center gap-1 overflow-x-auto border-b border-line-subtle ${className}`.trim()}
    />
  );
}

export interface TabProps extends Omit<AriaTabProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function Tab({ className = '', children, ...rest }: TabProps) {
  return (
    <AriaTab
      {...rest}
      className={`relative inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap px-3 text-[length:var(--text-sm)] font-medium text-fg-muted motion-safe:transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:bg-surface-interactive-hover hover:text-fg data-[pressed]:bg-surface-interactive-pressed data-[selected]:font-bold data-[selected]:text-fg data-[selected]:after:absolute data-[selected]:after:inset-x-2 data-[selected]:after:bottom-0 data-[selected]:after:h-[3px] data-[selected]:after:rounded-full data-[selected]:after:bg-accent data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed ${className}`.trim()}
    >
      {children}
    </AriaTab>
  );
}

export interface TabPanelProps extends Omit<AriaTabPanelProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function TabPanel({ className = '', children, ...rest }: TabPanelProps) {
  return (
    <AriaTabPanel {...rest} className={`outline-none ${className}`.trim()}>
      {children}
    </AriaTabPanel>
  );
}
