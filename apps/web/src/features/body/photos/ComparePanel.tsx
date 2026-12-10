import { useMemo, useState } from 'react';
import { Label, Slider, SliderOutput, SliderThumb, SliderTrack } from 'react-aria-components';
import type { PhotoRow } from '@/db';
import { SegmentedControl, SegmentedControlRow } from '@/ui/RadioGroup';
import { Select } from '@/ui/Select';
import type { TrendPoint } from '../data';
import { POSE_LABELS, longDate, weightText, type MassUnit } from '../text';
import { useBlobUrls } from './store';

type CompareMode = 'side' | 'slider';

export interface ComparePanelProps {
  /** Newest first (the order `usePhotos` returns). At least two. */
  readonly photos: readonly PhotoRow[];
  readonly points: readonly TrendPoint[];
  readonly numbersLight: boolean;
  readonly unit: MassUnit;
  readonly locale?: string;
}

/** The trend weight of the latest day on or before `day`, or `undefined` with none. */
export function trendWeightOn(points: readonly TrendPoint[], day: string): number | undefined {
  let found: TrendPoint | undefined;
  for (const point of points) {
    if (point.day <= day) found = point;
    else break;
  }
  return found?.trendKg;
}

/** `December 1, 2026 · Front`, plus the trend weight that day unless Numbers-light is on. */
export function compareLabel(
  photo: PhotoRow,
  points: readonly TrendPoint[],
  numbersLight: boolean,
  unit: MassUnit,
  locale?: string,
): string {
  const base = `${longDate(photo.day, locale)} · ${POSE_LABELS[photo.pose]}`;
  if (numbersLight) return base;
  const kg = trendWeightOn(points, photo.day);
  return kg === undefined ? base : `${base} · ${weightText(kg, unit, locale)}`;
}

/** Two photos side by side, or one over the other with a keyboard slider that reveals the second (BD-3). */
export function ComparePanel({ photos, points, numbersLight, unit, locale }: ComparePanelProps) {
  const oldest = photos[photos.length - 1] as PhotoRow;
  const newest = photos[0] as PhotoRow;
  const [leftId, setLeftId] = useState(oldest.id);
  const [rightId, setRightId] = useState(newest.id);
  const [mode, setMode] = useState<CompareMode>('side');
  const [reveal, setReveal] = useState(50);

  const left = photos.find((p) => p.id === leftId) ?? oldest;
  const right = photos.find((p) => p.id === rightId) ?? newest;
  const items = useMemo(
    () => [
      { id: left.id, blob: left.blob },
      { id: right.id, blob: right.blob },
    ],
    [left, right],
  );
  const urls = useBlobUrls(items);

  const options = photos.map((p) => ({
    id: p.id,
    label: `${longDate(p.day, locale)} · ${POSE_LABELS[p.pose]}`,
  }));
  const leftLabel = compareLabel(left, points, numbersLight, unit, locale);
  const rightLabel = compareLabel(right, points, numbersLight, unit, locale);

  return (
    <section
      aria-labelledby="compare-heading"
      className="flex flex-col gap-4"
      data-testid="compare-panel"
    >
      <h2 id="compare-heading" className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">
        Compare photos
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select
          label="Left photo"
          options={options}
          selectedKey={left.id}
          onSelectionChange={setLeftId}
        />
        <Select
          label="Right photo"
          options={options}
          selectedKey={right.id}
          onSelectionChange={setRightId}
        />
      </div>
      <SegmentedControlRow>
        <SegmentedControl<CompareMode>
          aria-label="Compare layout"
          options={[
            { value: 'side', label: 'Side by side' },
            { value: 'slider', label: 'Slider' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </SegmentedControlRow>
      {mode === 'side' ? (
        <div className="grid grid-cols-2 gap-3">
          <ComparePhoto url={urls.get(left.id)} label={leftLabel} />
          <ComparePhoto url={urls.get(right.id)} label={rightLabel} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="relative mx-auto aspect-[3/4] w-full max-w-[420px] overflow-hidden rounded-[var(--radius-md)] bg-surface-sunken">
            {urls.get(left.id) ? (
              <img
                src={urls.get(left.id)}
                alt={leftLabel}
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : null}
            {urls.get(right.id) ? (
              <img
                src={urls.get(right.id)}
                alt={rightLabel}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ clipPath: `inset(0 0 0 ${100 - reveal}%)` }}
              />
            ) : null}
          </div>
          <Slider
            value={reveal}
            onChange={(value) => {
              setReveal(value);
            }}
            minValue={0}
            maxValue={100}
            step={1}
            className="mx-auto flex w-full max-w-[420px] flex-col gap-2"
          >
            <div className="flex justify-between text-[length:var(--text-sm)] text-fg">
              <Label>Reveal the right photo</Label>
              <SliderOutput>{({ state }) => `${state.getThumbValue(0)}%`}</SliderOutput>
            </div>
            <SliderTrack className="relative flex h-11 items-center">
              <div className="h-1.5 w-full rounded-full bg-line-control" />
              <SliderThumb className="top-1/2 h-6 w-6 rounded-full border-2 border-accent bg-surface outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus" />
            </SliderTrack>
          </Slider>
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Left: {leftLabel}. Right: {rightLabel}.
          </p>
        </div>
      )}
    </section>
  );
}

function ComparePhoto({
  url,
  label,
}: {
  readonly url: string | undefined;
  readonly label: string;
}) {
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2">
      <div className="aspect-[3/4] w-full overflow-hidden rounded-[var(--radius-md)] bg-surface-sunken">
        {url ? <img src={url} alt={label} className="h-full w-full object-cover" /> : null}
      </div>
      <figcaption className="break-words text-[length:var(--text-sm)] text-fg-muted">
        {label}
      </figcaption>
    </figure>
  );
}
