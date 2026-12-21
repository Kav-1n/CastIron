/**
 * Water (NU-5): presets log in one tap with Undo, a custom amount takes two, and progress shows against the water
 * target when one is set. The diary shows the full panel; the Today card shows the compact one.
 */
import {
  Component,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { GlassWater, X } from 'lucide-react';
import { flOzToMl, mlToFlOz } from '@castiron/core/units';
import type { VolumeUnit, WaterLog } from '@castiron/core/schema';
import type { SettingsValue } from '@/db';
import { formatTimeOfDay } from '@/lib/dates';
import { formatVolume } from '@/lib/format';
import { runWhenIdle } from '@/lib/idle';
import { errorCode, log } from '@/lib/log';
import { retryableLazy } from '@/lib/quietLazy';
import { Button, IconButton } from '@/ui/Button';
import { MeterBar } from '@/ui/Progress';
import { logWater, removeWater } from '../data';
import { readDecimal } from '../numbers';

const LazyWaterCustomDialog = retryableLazy(() => import('./WaterCustomDialog'));
const CHUNK_FAILED_CUSTOM_WATER = "Couldn't open custom amount.";

interface WaterDialogBoundaryProps {
  readonly onError: () => void;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

interface WaterDialogBoundaryState {
  readonly failed: boolean;
}

class WaterDialogBoundary extends Component<WaterDialogBoundaryProps, WaterDialogBoundaryState> {
  override state: WaterDialogBoundaryState = { failed: false };

  static getDerivedStateFromError(): WaterDialogBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    log('warn', 'nutrition', 'widget.chunkFailed', {
      widget: 'waterCustomDialog',
      error: errorCode(error),
    });
    this.props.onError();
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="status"
        data-testid="water-custom-chunk-error"
        className={[
          'flex flex-wrap items-center justify-between gap-2',
          'rounded-md border border-line-subtle bg-surface-sunken p-3',
        ].join(' ')}
      >
        <p className="m-0 min-w-0 text-[length:var(--text-sm)] text-fg-muted">
          {CHUNK_FAILED_CUSTOM_WATER}
        </p>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            this.props.onRetry();
            this.setState({ failed: false });
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
}

export type WaterLogRecord = WaterLog;

/** The largest single water amount accepted, in ml (5 L). */
export const WATER_ML_MAX = 5_000;

export function waterMl(amount: { readonly value: number; readonly unit: VolumeUnit }): number {
  return amount.unit === 'floz' ? flOzToMl(amount.value) : amount.value;
}

export function totalWaterMl(logs: readonly WaterLogRecord[]): number {
  return logs.reduce((sum, log) => sum + waterMl(log.amount), 0);
}

function presetText(
  preset: { readonly value: number; readonly unit: VolumeUnit },
  display: VolumeUnit,
): string {
  return `+${formatVolume(waterMl(preset), display)}`;
}

export interface WaterPanelProps {
  readonly day: string;
  /** The current calendar day; when set and different from `day`, labels omit "today". */
  readonly today?: string;
  readonly logs: readonly WaterLogRecord[] | undefined;
  readonly settings: SettingsValue;
  readonly targetMl: number | null;
  /** The Today card: presets and progress only. */
  readonly compact?: boolean;
  readonly headingLevel?: 2 | 3;
}

export function WaterPanel({
  day,
  today,
  logs,
  settings,
  targetMl,
  compact = false,
  headingLevel = 2,
}: WaterPanelProps) {
  const display = settings.units.volume;
  const total = totalWaterMl(logs ?? []);
  const [customOpen, setCustomOpen] = useState(false);
  const [customMounted, setCustomMounted] = useState(false);
  const [customOpening, setCustomOpening] = useState(false);
  const [customErrorKey, setCustomErrorKey] = useState(0);
  const customReadyRef = useRef(false);
  const customOpeningRef = useRef(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [text, setText] = useState('');
  const [showError, setShowError] = useState(false);

  // Warm the lazy dialog chunk at idle after the card has painted, off the cold critical path.
  const logsReady = logs !== undefined;
  useEffect(() => {
    if (!logsReady || customReadyRef.current) return;
    return runWhenIdle(() => {
      void import('./WaterCustomDialog').catch(() => {});
    });
  }, [logsReady]);

  const handleCustomReady = () => {
    customReadyRef.current = true;
    customOpeningRef.current = false;
    setCustomOpening(false);
  };
  const handleCustomError = () => {
    customOpeningRef.current = false;
    setCustomOpening(false);
    setCustomOpen(false);
  };
  const handleCustomRetry = () => {
    if (!customReadyRef.current) {
      customOpeningRef.current = true;
      setCustomOpening(true);
    }
    setCustomOpen(true);
  };
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const read = readDecimal(text, {
    positive: true,
    max: display === 'floz' ? mlToFlOz(WATER_ML_MAX) : WATER_ML_MAX,
  });
  const unitLabel = display === 'floz' ? 'fl oz' : 'ml';

  const addCustom = async (event?: SyntheticEvent): Promise<void> => {
    event?.preventDefault();
    if (!read.ok) {
      setShowError(true);
      return;
    }
    if (await logWater(day, { value: read.value, unit: display }, display)) {
      setCustomOpen(false);
      setText('');
      setShowError(false);
    }
  };

  const isToday = today === undefined || day === today;
  const totalText = formatVolume(total, display);
  return (
    <section
      aria-labelledby={`water-${day}`}
      data-ui={compact ? undefined : 'card'}
      className={
        compact
          ? 'flex flex-col gap-3'
          : 'flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)]'
      }
      data-testid="water-panel"
    >
      <div className="flex items-center gap-2">
        <GlassWater aria-hidden="true" className="size-5 text-fg-muted" />
        <Heading
          id={`water-${day}`}
          className="text-[length:var(--text-base)] font-semibold text-fg"
        >
          Water
        </Heading>
      </div>
      {targetMl !== null && targetMl > 0 ? (
        <MeterBar
          label={isToday ? 'Water today' : 'Water'}
          value={total}
          maxValue={targetMl}
          valueText={`${totalText} of ${formatVolume(targetMl, display)}`}
          tone="water"
        />
      ) : (
        <p className="text-[length:var(--text-sm)] text-fg-muted">
          {isToday ? `${totalText} today` : totalText}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {settings.diary.waterPresets.map((preset, index) => (
          <Button
            key={`${String(preset.value)}-${preset.unit}-${String(index)}`}
            variant="secondary"
            aria-label={`Add ${formatVolume(waterMl(preset), display)} water`}
            onPress={() => {
              void logWater(day, preset, display);
            }}
          >
            {presetText(preset, display)}
          </Button>
        ))}
        <Button
          variant="secondary"
          isPending={customOpening}
          onPress={(event) => {
            if (customOpen || customOpeningRef.current) return;
            setOpener(event.target as HTMLElement);
            if (!customReadyRef.current) {
              customOpeningRef.current = true;
              setCustomOpening(true);
              setCustomErrorKey((k) => k + 1);
            }
            setCustomMounted(true);
            setCustomOpen(true);
          }}
        >
          Custom amount
        </Button>
      </div>
      {!compact && logs && logs.length > 0 ? (
        <ul className="flex flex-col" aria-label="Water logged">
          {[...logs]
            .sort((a, b) => a.loggedAt - b.loggedAt)
            .map((log) => {
              const label = formatVolume(waterMl(log.amount), display);
              return (
                <li
                  key={log.id}
                  className="flex items-center justify-between gap-2 text-[length:var(--text-sm)]"
                >
                  <span className="text-fg">
                    {label}
                    <span className="text-fg-muted">{` · ${formatTimeOfDay(log.loggedAt)}`}</span>
                  </span>
                  <IconButton
                    aria-label={`Remove ${label} water logged at ${formatTimeOfDay(log.loggedAt)}`}
                    onPress={() => {
                      void removeWater(log.id, label);
                    }}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </IconButton>
                </li>
              );
            })}
        </ul>
      ) : null}
      {customMounted ? (
        <WaterDialogBoundary
          key={customErrorKey}
          onError={handleCustomError}
          onRetry={handleCustomRetry}
        >
          <Suspense fallback={null}>
            <LazyWaterCustomDialog
              isOpen={customOpen}
              onOpenChange={setCustomOpen}
              opener={opener}
              display={display}
              unitLabel={unitLabel}
              maxMl={WATER_ML_MAX}
              text={text}
              onTextChange={setText}
              showError={showError}
              isValid={read.ok}
              onSubmit={addCustom}
              onReady={handleCustomReady}
            />
          </Suspense>
        </WaterDialogBoundary>
      ) : null}
    </section>
  );
}
