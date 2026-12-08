/**
 * Route 4: `/data` — Export & Import (`screens/account-settings-data.md` Route 4,
 * `B8.md` deliverable 8, PRD DP-1, DP-2, DP-3). Works 100% offline with zero account.
 */
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Link } from '@tanstack/react-router';
import type { ExerciseId } from '@castiron/core/schema';
import { ChevronLeft, Copy, Download, FileSpreadsheet, Image, Upload } from 'lucide-react';
import {
  exportCsv,
  exportData,
  importData,
  photoCount,
  type CsvKind,
  type ImportReport,
} from '@/db';
import { formatNumber } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ComboBox } from '@/ui/Select';
import { pushToast } from '@/ui/Toast';
import { APP_VERSION } from '../buildInfo';
import { SETTINGS_COPY } from '../copy';
import { saveDownloadFile } from '../download';
import { CSV_MAX_BYTES } from './csv';
import {
  JSON_INVALID_FILE_COPY,
  JSON_UNSUPPORTED_VERSION_COPY,
  formatImportFailuresText,
  prepareJsonImportFile,
} from './jsonImportPreview';
import { exportPhotosZip } from './photoZip';
import {
  commitWorkoutCsvImport,
  prepareWorkoutCsvImport,
  type ExerciseMatchEntry,
  type ExerciseResolution,
  type ParsedCsvWorkout,
  type SkippedWorkoutNotice,
  type WorkoutCsvSource,
} from './workoutCsvImport';

/**
 * Plain WAI-ARIA progress bar: avoids importing `ProgressBar` from `@/ui/Progress`, whose
 * `react-aria-components` barrel pulls React Aria's `NumberFormatter` and `Label` hooks into the
 * initial route chunk (`OnboardingPage.tsx:98`).
 */
function DataProgressBar({
  label,
  value = 0,
  maxValue = 100,
  isIndeterminate = false,
  valueLabel,
  className = '',
}: {
  readonly label: string;
  readonly value?: number;
  readonly maxValue?: number;
  readonly isIndeterminate?: boolean;
  readonly valueLabel?: string;
  readonly className?: string;
}) {
  const safeMax = Math.max(maxValue, 1);
  const clamped = Math.max(0, Math.min(value, safeMax));
  const pct = Math.round((clamped / safeMax) * 100);
  return (
    <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
      <div className="flex items-baseline justify-between gap-2 text-[length:var(--text-sm)]">
        <span className="font-medium text-fg">{label}</span>
        {valueLabel ? <span className="text-fg-muted">{valueLabel}</span> : null}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        {...(!isIndeterminate
          ? {
              'aria-valuemin': 0,
              'aria-valuemax': safeMax,
              'aria-valuenow': clamped,
              ...(valueLabel !== undefined ? { 'aria-valuetext': valueLabel } : {}),
            }
          : {})}
        data-ui="progress-track"
        className="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-surface-sunken"
      >
        <div
          data-ui="progress-fill"
          className={`h-full rounded-[var(--radius-full)] bg-accent transition-[width] duration-[var(--duration-normal)] ${isIndeterminate ? 'w-1/2 animate-pulse' : ''}`}
          style={isIndeterminate ? undefined : { width: `${String(pct)}%` }}
        />
      </div>
    </div>
  );
}

interface JsonPreviewState {
  readonly fileName: string;
  readonly parsed: unknown;
  readonly summaryText: string;
  readonly totalRecords: number;
}

interface CsvReviewState {
  readonly fileName: string;
  readonly source: WorkoutCsvSource;
  readonly workouts: readonly ParsedCsvWorkout[];
  readonly duplicateCount: number;
  readonly exercises: readonly ExerciseMatchEntry[];
  readonly allExerciseOptions: readonly { readonly id: ExerciseId; readonly label: string }[];
}

export function DataPage() {
  const jsonInputId = useId();
  const csvInputId = useId();
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [storedPhotoCount, setStoredPhotoCount] = useState<number>(0);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{
    readonly done: number;
    readonly total: number;
  } | null>(null);

  // JSON import state
  const [jsonBusy, setJsonBusy] = useState<'reading' | 'merging' | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonPreview, setJsonPreview] = useState<JsonPreviewState | null>(null);
  const [jsonReport, setJsonReport] = useState<ImportReport | null>(null);

  // Workout CSV import state
  const [csvBusy, setCsvBusy] = useState<'reading' | 'importing' | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvReview, setCsvReview] = useState<CsvReviewState | null>(null);
  const [csvResolutions, setCsvResolutions] = useState<ReadonlyMap<string, ExerciseResolution>>(
    () => new Map(),
  );
  const [csvSummary, setCsvSummary] = useState<{
    readonly importedWorkouts: number;
    readonly importedSets: number;
    readonly skippedWorkouts: readonly SkippedWorkoutNotice[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    photoCount()
      .then((n) => {
        if (active) setStoredPhotoCount(n);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const handleExportJson = async () => {
    setExportBusy('json');
    setExportStatus(null);
    try {
      const res = await exportData({ appVersion: APP_VERSION });
      const file = new File([res.text], res.filename, { type: 'application/json' });
      const outcome = await saveDownloadFile(file);
      if (outcome !== 'cancelled') {
        setExportStatus(`Saved ${res.filename}.`);
      }
    } catch {
      setExportStatus("Couldn't build the JSON backup right now. Try again.");
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportCsv = async (kind: CsvKind) => {
    setExportBusy(`csv-${kind}`);
    setExportStatus(null);
    try {
      const res = await exportCsv(kind);
      const file = new File([res.text], res.filename, { type: 'text/csv;charset=utf-8' });
      const outcome = await saveDownloadFile(file);
      if (outcome !== 'cancelled') {
        setExportStatus(`Saved ${res.filename} (${formatNumber(res.rows)} rows).`);
      }
    } catch {
      setExportStatus("Couldn't build the CSV export right now. Try again.");
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportPhotosZip = async () => {
    if (storedPhotoCount === 0) return;
    setExportBusy('photos');
    setExportStatus(null);
    setZipProgress(storedPhotoCount > 20 ? { done: 0, total: storedPhotoCount } : null);
    try {
      const res = await exportPhotosZip({
        onProgress: (done, total) => {
          if (total > 20) {
            setZipProgress({ done, total });
          }
        },
      });
      const outcome = await saveDownloadFile(res.file);
      if (outcome !== 'cancelled') {
        setExportStatus(
          `Saved ${res.file.name} (${formatNumber(res.exportedCount)} photo${res.exportedCount === 1 ? '' : 's'}).`,
        );
      }
    } catch {
      setExportStatus("Couldn't package progress photos right now. Try again.");
    } finally {
      setZipProgress(null);
      setExportBusy(null);
    }
  };

  const handleJsonFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setJsonError(null);
    setJsonPreview(null);
    setJsonReport(null);
    setJsonBusy('reading');
    try {
      const res = await prepareJsonImportFile(file);
      if (!res.ok) {
        setJsonError(res.message);
        return;
      }
      setJsonPreview({
        fileName: file.name,
        parsed: res.parsed,
        summaryText: res.summaryText,
        totalRecords: res.totalRecords,
      });
    } finally {
      setJsonBusy(null);
    }
  };

  const handleMergeJson = async () => {
    if (!jsonPreview) return;
    setJsonBusy('merging');
    setJsonError(null);
    try {
      const report = await importData(jsonPreview.parsed);
      if (!report.ok) {
        setJsonError(
          report.error === 'unsupportedVersion'
            ? JSON_UNSUPPORTED_VERSION_COPY
            : JSON_INVALID_FILE_COPY,
        );
        setJsonPreview(null);
        return;
      }
      setJsonReport(report);
      setJsonPreview(null);
    } catch {
      setJsonError(JSON_INVALID_FILE_COPY);
    } finally {
      setJsonBusy(null);
    }
  };

  const handleCopyImportFailures = async () => {
    if (!jsonReport || jsonReport.failed.length === 0) return;
    const text = formatImportFailuresText(jsonReport.failed);
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ message: 'Import details copied', variant: 'success' });
    } catch {
      setJsonError("Couldn't copy failure details automatically.");
    }
  };

  const handleCsvFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setCsvError(null);
    setCsvReview(null);
    setCsvSummary(null);

    if (file.size > CSV_MAX_BYTES) {
      setCsvError('This CSV file is over 25 MB. Split it into smaller files and try again.');
      return;
    }

    setCsvBusy('reading');
    try {
      const text = await file.text();
      const prepared = await prepareWorkoutCsvImport(text);
      if (!prepared.ok) {
        switch (prepared.error) {
          case 'tooLarge':
            setCsvError('This CSV file is over 25 MB. Split it into smaller files and try again.');
            return;
          case 'tooManyRows':
            setCsvError(
              'This CSV file has more than 100,000 rows. Split it into smaller files and try again.',
            );
            return;
          case 'empty':
          case 'noWorkouts':
            setCsvError('No workouts were found in this CSV file.');
            return;
          case 'malformedCsv':
          case 'unrecognizedFormat':
            setCsvError(
              "This file isn't a recognised Strong or Hevy workout CSV. Check the column headers and try again.",
            );
            return;
        }
      }

      const initialMap = new Map<string, ExerciseResolution>();
      for (const entry of prepared.exercises) {
        if (entry.autoMatched) {
          initialMap.set(entry.rawName, {
            kind: 'catalogOrExisting',
            exerciseId: entry.autoMatched.id,
          });
        }
      }
      setCsvResolutions(initialMap);
      setCsvReview({
        fileName: file.name,
        source: prepared.source,
        workouts: prepared.workouts,
        duplicateCount: prepared.duplicateCount,
        exercises: prepared.exercises,
        allExerciseOptions: prepared.allExerciseOptions,
      });
    } catch {
      setCsvError("Couldn't read that CSV file. Try again.");
    } finally {
      setCsvBusy(null);
    }
  };

  const setExerciseResolution = (rawName: string, resolution: ExerciseResolution | null) => {
    setCsvResolutions((prev) => {
      const next = new Map(prev);
      if (resolution === null) next.delete(rawName);
      else next.set(rawName, resolution);
      return next;
    });
  };

  const unmatchedExercises = csvReview
    ? csvReview.exercises.filter((e) => e.autoMatched === null)
    : [];
  const autoMatchedExercises = csvReview
    ? csvReview.exercises.filter((e) => e.autoMatched !== null)
    : [];
  const allUnmatchedResolved = unmatchedExercises.every((e) => csvResolutions.has(e.rawName));

  const handleCommitCsvImport = async () => {
    if (!csvReview || !allUnmatchedResolved) return;
    setCsvBusy('importing');
    setCsvError(null);
    try {
      const result = await commitWorkoutCsvImport(csvReview.workouts, csvResolutions);
      setCsvSummary({
        importedWorkouts: result.importedWorkouts,
        importedSets: result.importedSets,
        skippedWorkouts: result.skippedWorkouts,
      });
      setCsvReview(null);
      if (result.importedWorkouts > 0) {
        pushToast({
          variant: 'undo',
          message: `Imported ${formatNumber(result.importedWorkouts)} workout${result.importedWorkouts === 1 ? '' : 's'}`,
          action: {
            label: 'Undo',
            onAction: async () => {
              await result.undo();
              setCsvSummary(null);
              pushToast({ message: 'Workout import undone', variant: 'neutral' });
            },
          },
        });
      }
    } catch {
      setCsvError("Couldn't import those workouts right now. No data was changed.");
    } finally {
      setCsvBusy(null);
    }
  };

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <Link
          to="/more"
          aria-label="Back to More"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-md)] text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg lg:hidden"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
          Export &amp; Import
        </h1>
      </header>

      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 p-4 lg:p-6">
        <Banner variant="info">
          Exports are unencrypted files so you can read and move them anywhere — store them
          somewhere safe.
        </Banner>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          {/* Column 1: Export */}
          <section aria-labelledby="export-heading" className="flex flex-col gap-4">
            <h2
              id="export-heading"
              className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
            >
              Export your data
            </h2>

            <Card title="Full Castiron Backup (JSON)" headingLevel={3}>
              <div className="flex flex-col items-start gap-3">
                <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  Everything except photos, in versioned JSON format for lossless re-import.
                </p>
                <Button
                  variant="primary"
                  leadingIcon={<Download className="h-4 w-4" />}
                  isDisabled={exportBusy !== null}
                  onPress={() => {
                    void handleExportJson();
                  }}
                >
                  {exportBusy === 'json' ? 'Preparing JSON…' : 'Export JSON'}
                </Button>
              </div>
            </Card>

            <Card title="Spreadsheets (CSV)" headingLevel={3}>
              <div className="flex flex-col gap-3">
                <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  Formatted in your current display units for Excel, Numbers or Google Sheets.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<FileSpreadsheet className="h-4 w-4" />}
                    isDisabled={exportBusy !== null}
                    onPress={() => {
                      void handleExportCsv('sets');
                    }}
                  >
                    Workouts &amp; sets (.csv)
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<FileSpreadsheet className="h-4 w-4" />}
                    isDisabled={exportBusy !== null}
                    onPress={() => {
                      void handleExportCsv('diary');
                    }}
                  >
                    Food diary (.csv)
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={<FileSpreadsheet className="h-4 w-4" />}
                    isDisabled={exportBusy !== null}
                    onPress={() => {
                      void handleExportCsv('body');
                    }}
                  >
                    Body metrics (.csv)
                  </Button>
                </div>
              </div>
            </Card>

            <Card title="Progress Photos (.zip)" headingLevel={3}>
              <div className="flex flex-col items-start gap-3">
                <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  Bundles all on-device photos into a ZIP archive with a metadata manifest.
                </p>
                {storedPhotoCount === 0 ? (
                  <Button
                    variant="secondary"
                    leadingIcon={<Image className="h-4 w-4" />}
                    isDisabled
                  >
                    No photos stored
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    leadingIcon={<Image className="h-4 w-4" />}
                    isDisabled={exportBusy !== null}
                    onPress={() => {
                      void handleExportPhotosZip();
                    }}
                  >
                    {exportBusy === 'photos'
                      ? 'Building ZIP…'
                      : `Export photos (${formatNumber(storedPhotoCount)})`}
                  </Button>
                )}
                {zipProgress ? (
                  <DataProgressBar
                    label="Packaging progress photos"
                    value={zipProgress.done}
                    maxValue={zipProgress.total}
                    valueLabel={`${formatNumber(zipProgress.done)} / ${formatNumber(zipProgress.total)}`}
                    className="w-full"
                  />
                ) : null}
              </div>
            </Card>

            {exportStatus ? (
              <p role="status" className="m-0 text-[length:var(--text-sm)] font-medium text-fg">
                {exportStatus}
              </p>
            ) : null}
          </section>

          {/* Column 2: Import */}
          <section aria-labelledby="import-heading" className="flex flex-col gap-4">
            <h2
              id="import-heading"
              className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
            >
              Import data
            </h2>

            <Card title="Import Castiron JSON backup" headingLevel={3}>
              <div className="flex flex-col gap-3">
                <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  Validates every record and merges it by ID into your local data. Existing records
                  aren&apos;t duplicated.
                </p>

                <input
                  id={jsonInputId}
                  ref={jsonInputRef}
                  type="file"
                  accept=".json,application/json"
                  aria-label="Choose Castiron JSON backup file"
                  onChange={(e) => {
                    void handleJsonFileSelected(e);
                  }}
                  className="sr-only"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    leadingIcon={<Upload className="h-4 w-4" />}
                    isDisabled={jsonBusy !== null}
                    onPress={() => {
                      jsonInputRef.current?.click();
                    }}
                  >
                    Choose JSON backup
                  </Button>
                </div>

                {jsonBusy === 'reading' ? (
                  <DataProgressBar label="Reading backup file…" isIndeterminate />
                ) : null}

                {jsonBusy === 'merging' ? (
                  <DataProgressBar label="Merging backup records…" isIndeterminate />
                ) : null}

                {jsonError ? <Banner variant="danger">{jsonError}</Banner> : null}

                {jsonPreview && jsonBusy === null ? (
                  <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3.5">
                    <div className="flex flex-col gap-1">
                      <span className="font-[family-name:var(--font-mono)] text-[length:var(--text-xs)] text-fg-muted">
                        {jsonPreview.fileName}
                      </span>
                      <p className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">
                        {jsonPreview.summaryText}
                      </p>
                      <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                        Existing records aren&apos;t duplicated.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onPress={() => {
                          void handleMergeJson();
                        }}
                      >
                        Merge into my data
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => {
                          setJsonPreview(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : null}

                {jsonReport ? (
                  <div
                    role="status"
                    className="flex flex-col gap-2.5 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3.5 text-[length:var(--text-sm)]"
                  >
                    {jsonReport.imported === 0 && jsonReport.failedTotal === 0 ? (
                      <p className="m-0 font-semibold text-fg">Nothing new to import</p>
                    ) : (
                      <p className="m-0 font-semibold text-fg">
                        Imported {formatNumber(jsonReport.imported)} record
                        {jsonReport.imported === 1 ? '' : 's'}
                        {jsonReport.unchanged > 0
                          ? ` · ${formatNumber(jsonReport.unchanged)} unchanged`
                          : ''}
                        {jsonReport.failedTotal > 0
                          ? ` · ${formatNumber(jsonReport.failedTotal)} skipped`
                          : ''}
                      </p>
                    )}

                    {jsonReport.failedTotal > 0 ? (
                      <div className="flex flex-col items-start gap-2">
                        <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                          {formatNumber(jsonReport.failedTotal)} invalid record
                          {jsonReport.failedTotal === 1 ? ' was' : 's were'} skipped while the rest
                          merged safely.
                        </p>
                        <Button
                          variant="secondary"
                          size="sm"
                          leadingIcon={<Copy className="h-3.5 w-3.5" />}
                          onPress={() => {
                            void handleCopyImportFailures();
                          }}
                        >
                          Copy details
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </Card>

            <Card title="Import Hevy or Strong workout CSV" headingLevel={3}>
              <div className="flex flex-col gap-3">
                <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
                  Auto-detects Strong and Hevy CSV exports, matches exercises to Castiron&apos;s
                  catalog, and lets you map or create custom exercises before importing.
                </p>

                <input
                  id={csvInputId}
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="Choose Strong or Hevy workout CSV file"
                  onChange={(e) => {
                    void handleCsvFileSelected(e);
                  }}
                  className="sr-only"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    leadingIcon={<Upload className="h-4 w-4" />}
                    isDisabled={csvBusy !== null}
                    onPress={() => {
                      csvInputRef.current?.click();
                    }}
                  >
                    Choose workout CSV
                  </Button>
                </div>

                {csvBusy === 'reading' ? (
                  <DataProgressBar label="Reading workout CSV…" isIndeterminate />
                ) : null}

                {csvBusy === 'importing' ? (
                  <DataProgressBar label="Importing workouts…" isIndeterminate />
                ) : null}

                {csvError ? <Banner variant="danger">{csvError}</Banner> : null}

                {csvReview && csvBusy === null ? (
                  <div className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3.5">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase">
                        {csvReview.source === 'strong' ? 'Strong CSV' : 'Hevy CSV'} ·{' '}
                        {csvReview.fileName}
                      </span>
                      {csvReview.workouts.length === 0 && csvReview.duplicateCount > 0 ? (
                        <p className="m-0 text-[length:var(--text-sm)] font-medium text-fg">
                          {SETTINGS_COPY.csvAllDuplicates(
                            csvReview.duplicateCount,
                            formatNumber(csvReview.duplicateCount),
                          )}
                        </p>
                      ) : (
                        <>
                          <p className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">
                            Found {formatNumber(csvReview.workouts.length)} workout
                            {csvReview.workouts.length === 1 ? '' : 's'} across{' '}
                            {formatNumber(csvReview.exercises.length)} exercise
                            {csvReview.exercises.length === 1 ? '' : 's'}
                          </p>
                          {csvReview.duplicateCount > 0 ? (
                            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                              {SETTINGS_COPY.csvDuplicatesSkipped(
                                csvReview.duplicateCount,
                                formatNumber(csvReview.duplicateCount),
                              )}
                            </p>
                          ) : null}
                        </>
                      )}
                    </div>

                    {autoMatchedExercises.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[length:var(--text-xs)] font-semibold text-fg-muted">
                          Auto-matched ({formatNumber(autoMatchedExercises.length)})
                        </span>
                        <ul
                          tabIndex={0}
                          aria-label="Auto-matched exercises"
                          className="m-0 flex max-h-40 list-none flex-col gap-1 overflow-y-auto p-0 text-[length:var(--text-xs)] text-fg-muted"
                        >
                          {autoMatchedExercises.map((entry) => (
                            <li key={entry.rawName}>
                              <span className="text-fg">{entry.rawName}</span> →{' '}
                              <span>{entry.autoMatched?.name}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {unmatchedExercises.length > 0 ? (
                      <div className="flex flex-col gap-3 border-t border-line-subtle pt-3">
                        <span className="text-[length:var(--text-xs)] font-semibold text-fg">
                          Review unmatched exercises ({formatNumber(unmatchedExercises.length)})
                        </span>
                        {unmatchedExercises.map((entry) => {
                          const current = csvResolutions.get(entry.rawName);
                          const isCustom = current?.kind === 'createCustom';
                          const selectedCatalogId =
                            current?.kind === 'catalogOrExisting' ? current.exerciseId : null;
                          return (
                            <div
                              key={entry.rawName}
                              className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-3"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-[length:var(--text-sm)] font-semibold text-fg">
                                  {entry.rawName}
                                </span>
                                <span className="text-[length:var(--text-xs)] text-fg-muted">
                                  {formatNumber(entry.occurrences)} set
                                  {entry.occurrences === 1 ? '' : 's'}
                                </span>
                              </div>

                              <ComboBox
                                label={`Map ${entry.rawName} to catalog exercise`}
                                placeholder="Search exercises…"
                                options={csvReview.allExerciseOptions}
                                selectedKey={selectedCatalogId}
                                onSelectionChange={(id) => {
                                  if (id) {
                                    setExerciseResolution(entry.rawName, {
                                      kind: 'catalogOrExisting',
                                      exerciseId: id,
                                    });
                                  } else if (!isCustom) {
                                    setExerciseResolution(entry.rawName, null);
                                  }
                                }}
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <Button
                                  variant={isCustom ? 'primary' : 'secondary'}
                                  size="sm"
                                  onPress={() => {
                                    setExerciseResolution(
                                      entry.rawName,
                                      isCustom
                                        ? null
                                        : { kind: 'createCustom', customName: entry.rawName },
                                    );
                                  }}
                                >
                                  {isCustom
                                    ? `Creating custom "${entry.rawName}"`
                                    : 'Create custom exercise'}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        variant="primary"
                        size="sm"
                        isDisabled={csvReview.workouts.length === 0 || !allUnmatchedResolved}
                        onPress={() => {
                          void handleCommitCsvImport();
                        }}
                      >
                        Import {formatNumber(csvReview.workouts.length)} workout
                        {csvReview.workouts.length === 1 ? '' : 's'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => {
                          setCsvReview(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : null}

                {csvSummary ? (
                  <div
                    role="status"
                    className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3.5 text-[length:var(--text-sm)]"
                  >
                    <p className="m-0 font-semibold text-fg">
                      Imported {formatNumber(csvSummary.importedWorkouts)} workout
                      {csvSummary.importedWorkouts === 1 ? '' : 's'} (
                      {formatNumber(csvSummary.importedSets)} set
                      {csvSummary.importedSets === 1 ? '' : 's'})
                    </p>
                    {csvSummary.skippedWorkouts.length > 0 ? (
                      <div className="flex flex-col gap-1 text-[length:var(--text-xs)] text-fg-muted">
                        <span>
                          Skipped {formatNumber(csvSummary.skippedWorkouts.length)} workout
                          {csvSummary.skippedWorkouts.length === 1 ? '' : 's'}:
                        </span>
                        <ul className="m-0 list-disc pl-4">
                          {csvSummary.skippedWorkouts.map((item, i) => (
                            <li key={`${item.day}-${item.title}-${String(i)}`}>
                              {item.title} ({item.day}) —{' '}
                              {item.reason === 'over40Exercises'
                                ? 'more than 40 exercises'
                                : 'exceeds 40 KB sync limit'}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
