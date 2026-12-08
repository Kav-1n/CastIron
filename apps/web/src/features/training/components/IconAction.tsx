/**
 * A 44×44 icon-only action with a visible label (UI-refresh B5, Graphite Grid).
 *
 * - The button is `IconButton` from `@/ui/Button`, unchanged: no className fights its padding,
 *   radius or colour. The muted icon colour sits on the icon itself.
 * - The label is React Aria's `Tooltip` in the `TIP` look. It opens on hover (after a short delay)
 *   and on keyboard focus, closes on Escape, and links itself to the button with
 *   `aria-describedby`; the button's accessible name stays its `aria-label`.
 */
import type { LucideIcon } from 'lucide-react';
import { Tooltip, TooltipTrigger } from 'react-aria-components';
import { IconButton } from '@/ui/Button';
import { TIP } from './look';

export interface IconActionProps {
  /** Accessible name and visible tooltip text. */
  readonly label: string;
  /** A lucide icon; it is sized, coloured and hidden from assistive tech here. */
  readonly icon: LucideIcon;
  readonly onPress: () => void;
}

/** Icon size and colour: muted at rest, full text colour on hover. */
const ICON_CLASS = 'h-[18px] w-[18px] text-fg-muted group-hover:text-fg';

export function IconAction({ label, icon: Icon, onPress }: IconActionProps) {
  return (
    <TooltipTrigger delay={300} closeDelay={0}>
      <IconButton aria-label={label} className="group" onPress={onPress}>
        <Icon className={ICON_CLASS} aria-hidden="true" />
      </IconButton>
      <Tooltip offset={4} className={TIP}>
        {label}
      </Tooltip>
    </TooltipTrigger>
  );
}
