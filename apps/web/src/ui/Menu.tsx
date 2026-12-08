import type { ReactNode } from 'react';
import {
  DialogTrigger,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover as AriaPopover,
  type Key,
  type PopoverProps as AriaPopoverProps,
} from 'react-aria-components';

export interface PopoverProps extends Omit<AriaPopoverProps, 'className' | 'children'> {
  readonly className?: string;
  readonly children: ReactNode;
}

export function Popover({ className = '', children, offset = 6, ...rest }: PopoverProps) {
  return (
    <AriaPopover
      {...rest}
      offset={offset}
      className={`z-[var(--z-sheet)] rounded-[var(--radius-md)] border border-line bg-surface-overlay p-3 shadow-[var(--shadow-lg)] outline-none ${className}`.trim()}
    >
      {children}
    </AriaPopover>
  );
}

export { DialogTrigger };

export interface ActionMenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly destructive?: boolean;
  readonly isDisabled?: boolean;
}

export interface ActionMenuProps {
  readonly trigger: ReactNode;
  readonly items: readonly ActionMenuItem[];
  readonly onAction: (id: string) => void;
  readonly placement?: AriaPopoverProps['placement'];
}

export function ActionMenu({
  trigger,
  items,
  onAction,
  placement = 'bottom end',
}: ActionMenuProps) {
  const handleAction = (key: Key) => {
    onAction(String(key));
  };

  return (
    <MenuTrigger>
      {trigger}
      <AriaPopover
        placement={placement}
        offset={6}
        className="z-[var(--z-sheet)] min-w-[200px] rounded-[var(--radius-md)] border border-line bg-surface-overlay p-1 shadow-[var(--shadow-lg)] outline-none"
      >
        <Menu onAction={handleAction} className="outline-none">
          {items.map((item) => (
            <MenuItem
              key={item.id}
              id={item.id}
              isDisabled={item.isDisabled ?? false}
              className={`flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] outline-none cursor-pointer data-[focused]:bg-surface-interactive-hover data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed ${item.destructive ? 'text-danger-text' : 'text-fg'}`}
            >
              {item.icon ? (
                <span className="inline-flex shrink-0" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              <span>{item.label}</span>
            </MenuItem>
          ))}
        </Menu>
      </AriaPopover>
    </MenuTrigger>
  );
}
