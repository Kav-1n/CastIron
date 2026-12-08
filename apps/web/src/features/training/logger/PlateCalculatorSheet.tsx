/**
 * Plate Calculator Sheet (PRD TR-6, B6a deliverable 8, `science.md` §12).
 *
 * Uses core `plateLoad(target, bar, stock, collars)`:
 * - Selects the exercise's default bar (`exercisePrefs.barId`, else first bar in `settings.equipment.bars`).
 * - Shows stacked-plate SVG drawing + text breakdown (`"Per side: 25 + 5 + 1.25 kg"`).
 * - Shows nearest achievable lower and upper loads when exact inventory can't hit target;
 *   tapping one sets the row's weight directly.
 */
import { useMemo, useState } from 'react';
import { toKg, type MassUnit, type Measure } from '@castiron/core/schema';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import { plateLoad } from '@castiron/core/training';
import { kgToLb } from '@castiron/core/units';
import { useSettings } from '@/db';
import { formatMeasureMass, formatNumber } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { Select, type SelectOption } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';

export interface PlateCalculatorSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly exerciseName: string;
  readonly initialTarget: Measure<MassUnit>;
  readonly defaultBarId: string | null;
  readonly loadType: 'barbell' | 'plateLoaded';
  readonly onApplyWeight?: (weight: Measure<MassUnit>) => void;
  readonly opener?: HTMLElement | null;
}

function plateHeightPx(weightKg: number): number {
  if (weightKg >= 20) return 68;
  if (weightKg >= 15) return 60;
  if (weightKg >= 10) return 52;
  if (weightKg >= 5) return 42;
  if (weightKg >= 2.5) return 34;
  return 26;
}

function plateFillToken(weightKg: number): string {
  if (weightKg >= 25) return 'var(--chart-5)';
  if (weightKg >= 20) return 'var(--chart-1)';
  if (weightKg >= 15) return 'var(--chart-4)';
  if (weightKg >= 10) return 'var(--chart-3)';
  if (weightKg >= 5) return 'var(--chart-2)';
  return 'var(--chart-6)';
}

function convertMeasureValue(m: Measure<MassUnit>, unit: MassUnit): number {
  if (m.unit === unit) return m.value;
  return unit === 'kg' ? toKg(m) : kgToLb(m.value);
}

export function PlateCalculatorSheet({
  isOpen,
  onOpenChange,
  exerciseName,
  initialTarget,
  defaultBarId,
  loadType,
  onApplyWeight,
  opener,
}: PlateCalculatorSheetProps) {
  const settings = useSettings();
  const sep = decimalSeparatorFor();

  const bars = settings.equipment.bars;
  const [selectedBarId, setSelectedBarId] = useState<string>(() => {
    if (loadType === 'plateLoaded') return 'none';
    if (defaultBarId && bars.some((b) => b.id === defaultBarId)) return defaultBarId;
    return bars[0]?.id ?? 'none';
  });
  const [unit, setUnit] = useState<MassUnit>(initialTarget.unit);
  const [targetText, setTargetText] = useState<string>(() =>
    new Intl.NumberFormat(undefined, { useGrouping: false, maximumFractionDigits: 2 }).format(
      initialTarget.value,
    ),
  );
  const [includeCollars, setIncludeCollars] = useState<boolean>(
    settings.equipment.collars !== null,
  );

  const openKey = isOpen
    ? `${String(initialTarget.value)}:${initialTarget.unit}:${defaultBarId ?? ''}:${loadType}:${String(settings.equipment.collars !== null)}`
    : 'closed';
  const [prevOpenKey, setPrevOpenKey] = useState(openKey);

  if (prevOpenKey !== openKey) {
    setPrevOpenKey(openKey);
    if (isOpen) {
      setUnit(initialTarget.unit);
      setTargetText(
        new Intl.NumberFormat(undefined, { useGrouping: false, maximumFractionDigits: 2 }).format(
          initialTarget.value,
        ),
      );
      if (loadType === 'plateLoaded') {
        setSelectedBarId('none');
      } else if (defaultBarId && bars.some((b) => b.id === defaultBarId)) {
        setSelectedBarId(defaultBarId);
      } else {
        setSelectedBarId(bars[0]?.id ?? 'none');
      }
      setIncludeCollars(settings.equipment.collars !== null);
    }
  }

  const parsedTarget = useMemo(() => {
    const res = parseDecimal(targetText, { decimalSeparator: sep, allowNegative: false });
    return res.ok ? res.value : null;
  }, [sep, targetText]);

  const selectedBar = useMemo(() => {
    if (selectedBarId === 'none') return { value: 0, unit };
    const found = bars.find((b) => b.id === selectedBarId);
    return found ? found.weight : { value: 0, unit };
  }, [bars, selectedBarId, unit]);

  const collars = includeCollars ? settings.equipment.collars : null;

  const baseLoad = useMemo(() => {
    const barVal = convertMeasureValue(selectedBar, unit);
    const collarVal = collars ? 2 * convertMeasureValue(collars, unit) : 0;
    return barVal + collarVal;
  }, [collars, selectedBar, unit]);

  const result = useMemo(() => {
    if (parsedTarget === null) return null;
    return plateLoad(
      { value: parsedTarget, unit },
      selectedBar,
      settings.equipment.plates,
      collars,
    );
  }, [collars, parsedTarget, selectedBar, settings.equipment.plates, unit]);

  const barOptions: readonly SelectOption[] = [
    ...bars.map((b) => ({
      id: b.id,
      label: `${b.name} (${formatMeasureMass(b.weight)})`,
    })),
    { id: 'none', label: 'No bar (plate-loaded, 0)' },
  ];

  // Expand perSide into individual plate discs for the visual drawing + text list.
  const flatPlates = useMemo(() => {
    if (!result) return [];
    const discs: { readonly weight: Measure<MassUnit>; readonly key: string }[] = [];
    for (const entry of result.perSide) {
      for (let i = 0; i < entry.count; i += 1) {
        discs.push({
          weight: entry.weight,
          key: `${String(entry.weight.value)}-${entry.weight.unit}-${String(i)}`,
        });
      }
    }
    return discs;
  }, [result]);

  const perSideText = useMemo(() => {
    if (!result || flatPlates.length === 0) return 'No plates needed (bar only)';
    const sameUnit = flatPlates.every((p) => p.weight.unit === unit);
    if (sameUnit) {
      const nums = flatPlates
        .map((p) => formatNumber(p.weight.value, { maximumFractionDigits: 2 }))
        .join(' + ');
      return `Per side: ${nums} ${unit}`;
    }
    const items = flatPlates.map((p) => formatMeasureMass(p.weight)).join(' + ');
    return `Per side: ${items}`;
  }, [flatPlates, result, unit]);

  const targetLighterThanBar = parsedTarget !== null && parsedTarget < baseLoad - 1e-6;

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Plate calculator"
      description={exerciseName}
      desktopMode="drawer"
      {...(opener !== undefined ? { opener } : {})}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-end gap-2">
          <TextField
            label={`Target load (${unit})`}
            inputMode="decimal"
            value={targetText}
            onChange={setTargetText}
            className="flex-1"
          />
          <Button
            variant="secondary"
            onPress={() => {
              setUnit((prev) => (prev === 'kg' ? 'lb' : 'kg'));
            }}
          >
            {unit === 'kg' ? 'Switch to lb' : 'Switch to kg'}
          </Button>
        </div>

        <Select
          label="Bar"
          options={barOptions}
          selectedKey={selectedBarId}
          onSelectionChange={setSelectedBarId}
        />

        {settings.equipment.collars ? (
          <Switch
            isSelected={includeCollars}
            onChange={setIncludeCollars}
            description={`2 × ${formatMeasureMass(settings.equipment.collars)}`}
          >
            Include collars
          </Switch>
        ) : null}

        {targetLighterThanBar ? (
          <Banner variant="info">
            Target is lighter than the selected bar (
            {formatNumber(baseLoad, { maximumFractionDigits: 2 })} {unit}).
          </Banner>
        ) : null}

        {result ? (
          <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 sm:p-4">
            {/* Stacked-plate SVG drawing */}
            <svg viewBox="0 0 260 90" role="img" aria-label={perSideText} className="h-24 w-full">
              {/* Barbell sleeve */}
              <rect x="8" y="40" width="244" height="10" rx="3" fill="var(--border-strong)" />
              {/* Inner collar flange */}
              <rect x="34" y="28" width="8" height="34" rx="2" fill="var(--text-secondary)" />
              {flatPlates.map((disc, idx) => {
                const kg = toKg(disc.weight);
                const h = plateHeightPx(kg);
                const y = 45 - h / 2;
                const x = 46 + idx * 18;
                return (
                  <g key={disc.key}>
                    <rect
                      x={x}
                      y={y}
                      width="14"
                      height={h}
                      rx="3"
                      fill={plateFillToken(kg)}
                      stroke="var(--surface-canvas)"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-col gap-1">
              <p className="m-0 text-[1.0625rem] font-bold leading-snug text-fg tabular-nums">
                {perSideText}
              </p>
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted tabular-nums">
                Loaded total:{' '}
                <strong className="font-bold text-fg">
                  {formatNumber(result.load.value, { maximumFractionDigits: 2 })} {result.load.unit}
                </strong>
                {result.exact ? ' (exact match)' : ' (closest achievable)'}
              </p>
            </div>

            {!result.exact ? (
              <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
                <p className="m-0 text-[length:var(--text-xs)] text-fg-tertiary">
                  Your plate inventory cannot make that exact load. Choose the nearest achievable
                  weight:
                </p>
                <div className="flex flex-wrap gap-2">
                  {result.below !== null
                    ? (() => {
                        const belowVal = result.below;
                        return (
                          <Button
                            variant="secondary"
                            size="sm"
                            onPress={() => {
                              const rounded = Number(belowVal.toFixed(2));
                              setTargetText(
                                new Intl.NumberFormat(undefined, {
                                  useGrouping: false,
                                  maximumFractionDigits: 2,
                                }).format(rounded),
                              );
                              onApplyWeight?.({ value: rounded, unit });
                              onOpenChange(false);
                            }}
                          >
                            Use {formatNumber(belowVal, { maximumFractionDigits: 2 })} {unit}
                          </Button>
                        );
                      })()
                    : null}
                  {result.above !== null
                    ? (() => {
                        const aboveVal = result.above;
                        return (
                          <Button
                            variant="secondary"
                            size="sm"
                            onPress={() => {
                              const rounded = Number(aboveVal.toFixed(2));
                              setTargetText(
                                new Intl.NumberFormat(undefined, {
                                  useGrouping: false,
                                  maximumFractionDigits: 2,
                                }).format(rounded),
                              );
                              onApplyWeight?.({ value: rounded, unit });
                              onOpenChange(false);
                            }}
                          >
                            Use {formatNumber(aboveVal, { maximumFractionDigits: 2 })} {unit}
                          </Button>
                        );
                      })()
                    : null}
                </div>
              </div>
            ) : onApplyWeight && parsedTarget !== null ? (
              <div className="pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  onPress={() => {
                    onApplyWeight({ value: parsedTarget, unit });
                    onOpenChange(false);
                  }}
                >
                  Set row to {formatNumber(parsedTarget, { maximumFractionDigits: 2 })} {unit}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
