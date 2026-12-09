/**
 * The day's totals against its targets (D1 `components.md` §4.3). Every bar carries a text label, over-target is
 * neutral slate (WB-1, no judgement words), numbers-light hides all energy, and with targets off only the totals
 * line shows.
 */
import type { DailyTargets, EnergyUnit } from '@castiron/core/schema';
import { formatEnergy, formatMacro, formatNumber } from '@/lib/format';
import { SegmentedControl } from '@/ui/RadioGroup';
import { EnergyRing, MeterBar, type MacroTone } from '@/ui/Progress';
import type { NutrientSum, SummaryKey } from '../format';
import { NoBreakUnits } from './NoBreakUnits';

export interface MacroSummaryProps {
  readonly totals: Readonly<Record<SummaryKey, NutrientSum>>;
  /** Null when targets are off or none apply: totals only. */
  readonly targets: DailyTargets | null;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  /** Remaining (true) or consumed (false). */
  readonly showRemaining: boolean;
  /** Without it the Remaining/Consumed toggle is hidden. */
  readonly onShowRemainingChange?: (showRemaining: boolean) => void;
  readonly className?: string;
}

/** "1,560" and "kcal" from one formatted energy value, in the user's unit. */
export function energyParts(
  kcal: number,
  unit: EnergyUnit,
): { readonly value: string; readonly unit: string } {
  const text = formatEnergy(kcal, unit);
  const cut = text.lastIndexOf(' ');
  return cut < 0
    ? { value: text, unit: '' }
    : { value: text.slice(0, cut), unit: text.slice(cut + 1) };
}

function spokenUnit(unit: EnergyUnit): string {
  return unit === 'kj' ? 'kilojoules' : 'kilocalories';
}

/** The ring's accessible name, for example "Calories: 1,560 of 2,200 kilocalories consumed, 640 remaining". */
export function energyRingLabel(
  consumedKcal: number,
  targetKcal: number,
  unit: EnergyUnit,
): string {
  const name = unit === 'kj' ? 'Energy' : 'Calories';
  const consumed = energyParts(consumedKcal, unit).value;
  const target = energyParts(targetKcal, unit).value;
  const head = `${name}: ${consumed} of ${target} ${spokenUnit(unit)} consumed`;
  const diff = targetKcal - consumedKcal;
  if (diff >= 0) return `${head}, ${energyParts(diff, unit).value} remaining`;
  return `${head}, over by ${energyParts(-diff, unit).value} ${spokenUnit(unit)}`;
}

/**
 * "1,840 kcal · 148 g P · 190 g C · 56 g F · 21 g fiber"; numbers-light drops energy only (fibre stays, D1
 * `content.md` §3.3). Values nobody logged show "—".
 */
export function totalsLine(
  totals: Readonly<Record<SummaryKey, NutrientSum>>,
  unit: EnergyUnit,
  numbersLight: boolean,
): string {
  const part = (key: 'proteinG' | 'carbsG' | 'fatG' | 'fiberG', letter: string): string =>
    totals[key].known === 0 ? `— ${letter}` : `${formatMacro(totals[key].sum)} ${letter}`;
  const macros = [
    part('proteinG', 'P'),
    part('carbsG', 'C'),
    part('fatG', 'F'),
    part('fiberG', 'fiber'),
  ];
  if (numbersLight) return macros.join(' · ');
  const energy =
    totals.energyKcal.known === 0 ? '— kcal' : formatEnergy(totals.energyKcal.sum, unit);
  return [energy, ...macros].join(' · ');
}

const BARS: readonly {
  key: 'proteinG' | 'carbsG' | 'fatG' | 'fiberG';
  label: string;
  tone: MacroTone;
}[] = [
  { key: 'proteinG', label: 'Protein', tone: 'protein' },
  { key: 'carbsG', label: 'Carbs', tone: 'carbs' },
  { key: 'fatG', label: 'Fat', tone: 'fat' },
  { key: 'fiberG', label: 'Fiber', tone: 'fiber' },
];

const METER_UNIT_CLASSES = [
  '[&_.text-fg]:inline-flex [&_.text-fg]:flex-wrap [&_.text-fg]:items-baseline',
  '[&_.text-fg]:gap-x-1.5 [&_.text-fg]:whitespace-nowrap [&_.text-fg>span]:ml-0',
].join(' ');

function grams(value: number): string {
  return formatMacro(value);
}

function macroSubtext(
  consumed: number,
  target: number,
  showRemaining: boolean,
): string | undefined {
  const diff = target - consumed;
  if (diff < 0) return `+${grams(-diff)} above`;
  return showRemaining ? `${grams(diff)} left` : undefined;
}

export function MacroSummary({
  totals,
  targets,
  energyUnit,
  numbersLight,
  showRemaining,
  onShowRemainingChange,
  className = '',
}: MacroSummaryProps) {
  if (!targets) {
    return (
      <div data-testid="macro-summary" className={`flex flex-col gap-1 ${className}`.trim()}>
        <p className="text-[length:var(--text-lg)] font-semibold text-fg">
          <NoBreakUnits text={totalsLine(totals, energyUnit, numbersLight)} />
        </p>
        <p className="text-[length:var(--text-sm)] text-fg-muted">
          Targets are off. Showing totals only.
        </p>
      </div>
    );
  }

  const energy = totals.energyKcal.sum;
  const target = targets.energyKcal;
  const over = energy > target;
  const ring = showRemaining
    ? over
      ? {
          value: energyParts(energy - target, energyUnit).value,
          label: `${energyParts(0, energyUnit).unit} over`,
        }
      : {
          value: energyParts(target - energy, energyUnit).value,
          label: `${energyParts(0, energyUnit).unit} left`,
        }
    : {
        value: energyParts(energy, energyUnit).value,
        label: `/ ${formatEnergy(target, energyUnit)}`,
      };

  const displayControl = onShowRemainingChange ? (
    <SegmentedControl<'remaining' | 'consumed'>
      aria-label="Macro display"
      options={[
        { value: 'remaining', label: 'Remaining' },
        { value: 'consumed', label: 'Consumed' },
      ]}
      value={showRemaining ? 'remaining' : 'consumed'}
      onChange={(next) => {
        onShowRemainingChange(next === 'remaining');
      }}
      className="w-full @[16rem]:w-auto"
    />
  ) : null;

  return (
    <div
      data-testid="macro-summary"
      className={`@container flex flex-col gap-3 ${className}`.trim()}
    >
      <div className="flex flex-col gap-3 @[16rem]:flex-row @[16rem]:items-center">
        {numbersLight ? null : (
          <div className="flex shrink-0 flex-col items-center gap-2">
            <EnergyRing
              consumed={energy}
              target={target}
              centerValue={ring.value}
              centerLabel={ring.label}
              ariaLabel={energyRingLabel(energy, target, energyUnit)}
            />
          </div>
        )}
        <div className={`flex min-w-0 flex-1 flex-col ${numbersLight ? 'gap-3' : 'gap-2'}`}>
          {/* Numbers-light hides energy only: Fiber stays with the macros (D1 `content.md` §3.3). */}
          {BARS.map((bar, index) => {
            const value = totals[bar.key].sum;
            const goal = targets[bar.key];
            const hero = numbersLight && index === 0;
            const subtext = macroSubtext(value, goal, showRemaining);
            return (
              <MeterBar
                key={bar.key}
                label={bar.label}
                value={value}
                maxValue={goal}
                tone={bar.tone}
                valueText={`${formatNumber(Math.round(value))} / ${grams(goal)}`}
                {...(subtext ? { subtext } : {})}
                className={`${METER_UNIT_CLASSES} ${hero ? 'text-[length:var(--text-lg)]' : ''}`.trim()}
              />
            );
          })}
        </div>
      </div>
      {displayControl ? (
        <div className="flex w-full @[16rem]:justify-end">{displayControl}</div>
      ) : null}
    </div>
  );
}
