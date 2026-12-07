import type { EnergyUnit } from '@castiron/core/schema';
import { formatEnergy, formatMacro } from '@/lib/format';

export interface PreviewTargets {
  readonly energyKcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly fiberG: number;
}

export interface TargetsPreviewProps {
  /** `null` when there is nothing to show (Off, or the data does not compute yet). */
  readonly targets: PreviewTargets | null;
  readonly energyUnit: EnergyUnit;
  /** Numbers-light hides the energy figure everywhere. */
  readonly numbersLight: boolean;
  /** What to say instead of numbers, for example the Off note. */
  readonly emptyText: string;
}

/** The live result of the editor: today's energy and macros as the saved targets would read. */
export function TargetsPreview({
  targets,
  energyUnit,
  numbersLight,
  emptyText,
}: TargetsPreviewProps) {
  if (targets === null) {
    return <p className="text-[length:var(--text-sm)] text-fg-muted">{emptyText}</p>;
  }
  const macros: readonly (readonly [string, number])[] = [
    ['Protein', targets.proteinG],
    ['Carbs', targets.carbsG],
    ['Fat', targets.fatG],
    ['Fiber', targets.fiberG],
  ];
  return (
    <div className="flex flex-col gap-3">
      {numbersLight ? null : (
        <p
          className="text-[length:var(--text-2xl)] font-semibold text-fg"
          data-testid="targets-preview-energy"
        >
          {formatEnergy(targets.energyKcal, energyUnit)}
          <span className="ml-2 text-[length:var(--text-sm)] font-normal text-fg-muted">a day</span>
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2" data-testid="targets-preview-macros">
        {macros.map(([label, grams]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-2 border-b border-line-subtle pb-1"
          >
            <dt className="text-[length:var(--text-sm)] text-fg-muted">{label}</dt>
            <dd className="text-[length:var(--text-base)] text-fg">{formatMacro(grams)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
