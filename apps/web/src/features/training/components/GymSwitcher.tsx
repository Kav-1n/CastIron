/**
 * GymSwitcher menu button (PRD PG-8, B6a deliverable 21, `screens/train.md`).
 *
 * Renders ONLY when the user has 2 or more gym profiles. Displays `"Training at: <gym>"`
 * wrapping cleanly up to 40 characters without truncation. Uses React Aria `MenuTrigger` + `Menu`,
 * marking the active gym as selected; picking another gym writes `activeId` via `writeGyms`.
 */
import {
  Button as AriaButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  type Key,
} from 'react-aria-components';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { announcePolite } from '@/ui/Toast';
import { GYM_COPY } from '../copy';
import { useGyms } from '../gyms';
import { writeGyms } from '../gymWrite';

export interface GymSwitcherProps {
  readonly className?: string;
  /** Optional callback invoked after switching the active gym. */
  readonly onSwitch?: (gymId: string) => void;
}

export function GymSwitcher({ className = '', onSwitch }: GymSwitcherProps) {
  const { gyms, active } = useGyms();

  if (gyms.list.length < 2) {
    return null;
  }

  const handleAction = async (key: Key) => {
    const nextId = String(key);
    if (nextId === active.id) return;
    const chosen = gyms.list.find((g) => g.id === nextId);
    if (!chosen) return;
    await writeGyms({ ...gyms, activeId: nextId });
    announcePolite(`Switched active gym to ${chosen.name}`);
    onSwitch?.(nextId);
  };

  return (
    <MenuTrigger>
      <AriaButton
        data-ui="control"
        className={`inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-3 py-2 text-left text-[length:var(--text-sm)] font-medium text-fg transition-colors duration-[var(--duration-fast)] hover:bg-surface-interactive-hover cursor-pointer ${className}`.trim()}
      >
        <MapPin className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
        <span className="break-words">{GYM_COPY.trainingAt(active.name)}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
      </AriaButton>
      <Popover
        placement="bottom start"
        offset={6}
        className="z-[var(--z-sheet)] min-w-[220px] max-w-[320px] rounded-[var(--radius-md)] border border-line bg-surface-overlay p-1 shadow-[var(--shadow-lg)] outline-none"
      >
        <Menu
          aria-label="Choose active gym"
          selectionMode="single"
          selectedKeys={new Set([active.id])}
          onAction={(key) => {
            void handleAction(key);
          }}
          className="outline-none"
        >
          {gyms.list.map((gym) => {
            const isActive = gym.id === active.id;
            return (
              <MenuItem
                key={gym.id}
                id={gym.id}
                textValue={gym.name}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive data-[selected]:bg-surface-selected data-[selected]:font-semibold data-[selected]:text-accent-text"
              >
                <span className="break-words">{gym.name}</span>
                {isActive ? (
                  <Check className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                ) : null}
              </MenuItem>
            );
          })}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
