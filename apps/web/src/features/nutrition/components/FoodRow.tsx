/**
 * One food in a list (Add Food tabs, B5b library). Two sibling buttons, never nested: the row opens the serving
 * picker, and `+` logs the food at the shown amount in one tap. The `+` name says exactly what will happen, for
 * example "Log 180 grams Chicken breast, grilled to Lunch".
 */
import type { ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components/Button';
import { Plus } from 'lucide-react';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { IconButton } from '@/ui/Button';
import { amountSpoken, amountText, entryEnergy, macroLine } from '../format';
import { ProvenancePill, type EntrySource } from './ProvenancePill';

export interface FoodRowProps {
  readonly name: string;
  readonly brand?: string | null;
  readonly source: EntrySource;
  /** The amount and energy (or macros in numbers-light), for example "180 g · 297 kcal". */
  readonly detail: string;
  /** A second line, for example "Usual around 12:30 PM". */
  readonly subtitle?: string;
  /** Accessible name of `+`; see {@link logLabel}. */
  readonly logLabel: string;
  /** Badges after the name (estimated, check the label). */
  readonly badges?: ReactNode;
  /** Opens the serving picker. Without it the row is text only. */
  readonly onOpen?: () => void;
  readonly onLog: () => void;
  readonly isLogDisabled?: boolean;
}

/** "180 g · 297 kcal", or "180 g · P 26 g · C 0 g · F 3 g" in numbers-light. */
export function foodDetail(
  snapshot: NutritionSnapshot,
  energyUnit: EnergyUnit,
  numbersLight: boolean,
): string {
  const amount = amountText(snapshot);
  const value = numbersLight
    ? macroLine(snapshot.totals, true)
    : (entryEnergy(snapshot, energyUnit)?.text ?? macroLine(snapshot.totals, true));
  return [amount, value].filter((part) => part !== '').join(' · ');
}

/** "Log 180 grams Chicken breast, grilled to Lunch". */
export function logLabel(snapshot: NutritionSnapshot, where: string): string {
  const amount = amountSpoken(snapshot);
  return `Log ${amount ? `${amount} ` : ''}${snapshot.name} to ${where}`;
}

export function FoodRow({
  name,
  brand = null,
  source,
  detail,
  subtitle,
  logLabel: plusLabel,
  badges,
  onOpen,
  onLog,
  isLogDisabled = false,
}: FoodRowProps) {
  const body = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="line-clamp-2 min-w-0 break-words font-medium text-fg">{name}</span>
        <ProvenancePill source={source} />
        {badges}
      </span>
      {brand ? (
        <span className="break-words text-[length:var(--text-sm)] text-fg-muted">{brand}</span>
      ) : null}
      <span className="text-[length:var(--text-sm)] text-fg-muted">{detail}</span>
      {subtitle ? (
        <span className="text-[length:var(--text-sm)] text-fg-muted">{subtitle}</span>
      ) : null}
    </span>
  );
  return (
    <div data-testid="food-row" className="flex items-center gap-2 py-1">
      {onOpen ? (
        <AriaButton
          onPress={onOpen}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center rounded-[var(--radius-md)] px-2 py-1.5 hover:bg-surface-interactive data-[pressed]:bg-surface-selected"
        >
          {body}
        </AriaButton>
      ) : (
        <div className="flex min-h-11 min-w-0 flex-1 items-center px-2 py-1.5">{body}</div>
      )}
      <IconButton
        aria-label={plusLabel}
        variant="tinted"
        onPress={onLog}
        isDisabled={isLogDisabled}
      >
        <Plus aria-hidden="true" className="size-5" />
      </IconButton>
    </div>
  );
}
