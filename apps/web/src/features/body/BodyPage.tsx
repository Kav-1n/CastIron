import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Camera, Plus } from 'lucide-react';
import { useSettings } from '@/db';
import { Banner, Button, Card, EmptyState, LoadingSkeleton, SplitPane } from '@/ui';
import { BodyErrorBoundary, LINK_BUTTON_CLASS, RouterLink } from './chrome';
import { useBodyMetrics, useWeightTrendState, type BodyMetricRow } from './data';
import { type MeasureKind } from './entry';
import { MeasurementsPanel } from './MeasurementsPanel';
import { MetricSheet, type SheetMode } from './MetricSheet';
import { validateBodySearch } from './search';
import { COPY } from './text';
import { WeighInHistory } from './WeighInHistory';
import { WeightTrendCard } from './WeightTrendCard';

interface SheetState {
  readonly mode: SheetMode;
  readonly editing?: BodyMetricRow;
  readonly initialKind?: MeasureKind;
  readonly opener: HTMLElement | null;
}

/** `/body`: weight trend, weigh-ins, measurements and a link to progress photos (BD-1, BD-2, WB-2). */
export function BodyPage() {
  return (
    <BodyErrorBoundary area="Body">
      <BodyContent />
    </BodyErrorBoundary>
  );
}

function openerOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof HTMLElement ? target : null;
}

function BodyContent() {
  const settings = useSettings();
  const numbersLight = settings.wellbeing.numbersLight;
  const units = settings.units;
  const rows = useBodyMetrics();
  const { trend } = useWeightTrendState();
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<SheetState | null>(null);

  // `/body?sheet=weight` (Today card, quick action, palette) opens the sheet once and then drops the param, so a
  // reload or the Back button does not reopen it. An unknown value is ignored.
  const requested = validateBodySearch(search).sheet;
  const [seenRequest, setSeenRequest] = useState<SheetMode | undefined>(undefined);
  if (requested !== seenRequest) {
    setSeenRequest(requested);
    if (requested !== undefined) setSheet({ mode: requested, opener: null });
  }
  useEffect(() => {
    if (requested !== undefined) void navigate({ href: '/body', replace: true });
  }, [requested, navigate]);

  const weighIns = useMemo(() => (rows ?? []).filter((row) => row.kind === 'weight'), [rows]);

  const openWeight = (opener: HTMLElement | null) => {
    setSheet({ mode: 'weight', opener });
  };
  const openMeasure = (opener: HTMLElement | null) => {
    setSheet({ mode: 'measure', opener });
  };
  const edit = (row: BodyMetricRow) => {
    setSheet({ mode: row.kind === 'weight' ? 'weight' : 'measure', editing: row, opener: null });
  };

  const loading = rows === undefined || trend === undefined;

  const main = loading ? (
    <LoadingSkeleton label="Loading your body data" lines={5} />
  ) : numbersLight ? (
    <Banner variant="wellbeing" title="Numbers-light is on">
      {COPY.numbersLightWeight}
    </Banner>
  ) : weighIns.length === 0 ? (
    <EmptyState
      title="No weigh-ins yet"
      description={COPY.emptyWeight}
      action={
        <Button
          variant="primary"
          onPress={() => {
            openWeight(null);
          }}
        >
          Log weigh-in
        </Button>
      }
    />
  ) : (
    <div className="flex flex-col gap-5">
      <Card>
        <WeightTrendCard trend={trend} unit={units.mass} />
      </Card>
      <Card title="Recent weigh-ins" headingLevel={2}>
        <WeighInHistory rows={weighIns} points={trend.points} unit={units.mass} onEdit={edit} />
      </Card>
    </div>
  );

  const aside = (
    <div className="flex flex-col gap-5">
      {rows ? (
        <MeasurementsPanel
          rows={rows}
          units={units}
          onAdd={() => {
            openMeasure(null);
          }}
          onEdit={edit}
        />
      ) : null}
      <Card title="Progress photos" headingLevel={2}>
        <p className="m-0 mb-3 text-[length:var(--text-sm)] text-fg-muted">
          Private photos with side-by-side compare. They stay on this device.
        </p>
        <RouterLink to="/body/photos" className={LINK_BUTTON_CLASS}>
          <Camera className="h-4 w-4" aria-hidden="true" />
          Open progress photos
        </RouterLink>
      </Card>
    </div>
  );

  return (
    <div className="flex flex-col" data-testid="body-page">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center justify-between gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <h1 className="m-0 min-w-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
          Body
        </h1>
        <div className="flex shrink-0 items-center gap-2">
          <RouterLink to="/body/photos" className={`${LINK_BUTTON_CLASS} lg:hidden`}>
            Photos
          </RouterLink>
          <Button
            variant="primary"
            leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onPress={(event) => {
              openWeight(openerOf(event.target));
            }}
          >
            Log weigh-in
          </Button>
        </div>
      </header>
      <div className="p-4 lg:p-6">
        <SplitPane variant="main-inspector" primary={main} secondary={aside} />
      </div>
      {sheet ? (
        <MetricSheet
          key={`${sheet.mode}:${sheet.editing?.id ?? 'new'}`}
          isOpen
          onOpenChange={(open) => {
            if (!open) setSheet(null);
          }}
          mode={sheet.mode}
          editing={sheet.editing}
          {...(sheet.initialKind ? { initialKind: sheet.initialKind } : {})}
          opener={sheet.opener}
        />
      ) : null}
    </div>
  );
}
