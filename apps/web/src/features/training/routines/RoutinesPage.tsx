/**
 * Routines list & desktop SplitPane editor (`/train/routines?folder=&q=&archived=1&selected=`,
 * PRD PG-1, PG-7, PG-8; `screens/train.md` Route 4; B6b-1 deliverables 1, 2 & 6).
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  Archive,
  ChevronLeft,
  Copy,
  FolderPlus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { NAME_MAX, normalizeText, type TableRecord } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings } from '@/db';
import { formatDuration } from '@/lib/format';
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { SplitPane } from '@/ui/SplitPane';
import { TextField } from '@/ui/TextField';
import { ToggleButton } from '@/ui/ToggleButton';
import { pushToast } from '@/ui/Toast';
import { useActiveWorkout, useAllExercises, useExercisePrefsMap } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { startWorkoutFromRoutine } from '../programs/actions';
import { findUnfittingRoutineSlots } from '../programs/adapt';
import { StartRoutineSheet } from '../programs/StartRoutineSheet';
import { PROGRAM_COPY, ROUTINE_COPY, type ReadinessScore } from '../progression/copy';
import { useReadinessStart } from '../progression/useReadinessStart';
import { parseRoutinesSearch } from '../routes';
import { ICON_ACTION, INTERACTIVE, PAGE_TITLE, TIP } from '../components/look';
import { ROUTINE_ESTIMATE_COPY } from './copy';
import {
  activeRoutineFolders,
  duplicateRoutine,
  moveRoutineToFolder,
  renameRoutineFolder,
  setRoutineArchived,
  useRoutines,
} from './data';
import { createRoutineRestResolver, estimateRoutineDurationSec } from './estimate';
import { RoutineEditorView } from './RoutineEditorView';

export function RoutinesPage() {
  const navigate = useNavigate();
  const rawSearch: Record<string, unknown> = useSearch({ strict: false });
  const search = parseRoutinesSearch(rawSearch);

  const routines = useRoutines();
  const activeWorkout = useActiveWorkout();
  const { byId: exercisesById } = useAllExercises();
  const settings = useSettings();
  const prefsMap = useExercisePrefsMap();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();

  const restForSlot = useMemo(
    () =>
      createRoutineRestResolver({
        exercisesById,
        prefsById: prefsMap,
        restDefaults: settings.restDefaults,
      }),
    [exercisesById, prefsMap, settings.restDefaults],
  );

  const [creatingOnDesktop, setCreatingOnDesktop] = useState(false);
  const [startSheetState, setStartSheetState] = useState<{
    readonly open: boolean;
    readonly routine: TableRecord<'routines'> | null;
    readonly readiness: ReadinessScore | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, routine: null, readiness: null, opener: null });
  const [folderDialog, setFolderDialog] = useState<
    | { readonly kind: 'closed' }
    | { readonly kind: 'rename'; readonly from: string; readonly draft: string }
    | { readonly kind: 'move'; readonly routine: TableRecord<'routines'>; readonly draft: string }
  >({ kind: 'closed' });
  const [startingId, setStartingId] = useState<string | null>(null);
  const { startWithReadiness, promptElement: readinessPrompt } = useReadinessStart({
    isBusy: startingId !== null,
  });

  const folder = search.folder ?? '';
  const query = search.q ?? '';
  const showArchived = search.archived === true;
  const selectedId = search.selected ?? null;

  const updateSearch = (patch: {
    readonly folder?: string | undefined;
    readonly q?: string | undefined;
    readonly archived?: boolean | undefined;
    readonly selected?: string | undefined;
  }) => {
    const next = {
      folder: 'folder' in patch ? patch.folder : search.folder,
      q: 'q' in patch ? patch.q : search.q,
      archived: 'archived' in patch ? patch.archived : search.archived,
      selected: 'selected' in patch ? patch.selected : search.selected,
    };
    void navigate({
      to: '/train/routines',
      search: next,
      replace: true,
    });
  };

  const folders = useMemo(() => activeRoutineFolders(routines ?? []), [routines]);

  const filtered = useMemo(() => {
    const list = routines ?? [];
    const normQ = normalizeText(query);
    return list.filter((r) => {
      if (!showArchived && r.archived) return false;
      if (folder && r.folder !== folder) return false;
      if (normQ) {
        const hay = normalizeText(
          `${r.name} ${r.folder} ${r.exercises.map((s) => exercisesById.get(s.exerciseId)?.name ?? '').join(' ')}`,
        );
        if (!hay.includes(normQ)) return false;
      }
      return true;
    });
  }, [exercisesById, folder, query, routines, showArchived]);

  const selectedRoutine = useMemo(() => {
    if (creatingOnDesktop) return null;
    if (!routines) return null;
    if (selectedId) {
      const match = routines.find((r) => r.id === selectedId);
      if (match) return match;
    }
    return filtered[0] ?? null;
  }, [creatingOnDesktop, filtered, routines, selectedId]);

  const startRoutineNow = async (
    routine: TableRecord<'routines'>,
    readiness: ReadinessScore | null,
    opener: HTMLElement | null,
  ) => {
    const unfitting = findUnfittingRoutineSlots(routine.exercises, activeGym, lookup);
    if (unfitting.length > 0) {
      setStartSheetState({ open: true, routine, readiness, opener });
      return;
    }
    setStartingId(routine.id);
    try {
      const created = await startWorkoutFromRoutine({ routine, readiness });
      void navigate({ to: '/train/workout/$id', params: { id: created.id } });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
      });
    } finally {
      setStartingId(null);
    }
  };

  const handleStartRoutine = (routine: TableRecord<'routines'>, opener: HTMLElement | null) => {
    if (activeWorkout) {
      void navigate({ to: '/train/workout/$id', params: { id: activeWorkout.id } });
      return;
    }
    startWithReadiness({
      workoutLabel: routine.name,
      opener,
      onStart: (readiness) => startRoutineNow(routine, readiness, opener),
    });
  };

  const handleArchiveToggle = async (routine: TableRecord<'routines'>) => {
    const nextArchived = !routine.archived;
    const { undo } = await setRoutineArchived(routine, nextArchived);
    // If we just archived the last routine in the active folder filter, reset to All.
    if (nextArchived && folder && routine.folder === folder) {
      const remaining = (routines ?? []).filter(
        (r) => r.id !== routine.id && !r.archived && r.folder === folder,
      );
      if (remaining.length === 0) {
        updateSearch({ folder: undefined });
      }
    }
    pushToast({
      variant: 'undo',
      message: nextArchived
        ? ROUTINE_COPY.archivedToast(routine.name)
        : ROUTINE_COPY.unarchivedToast(routine.name),
      action: {
        label: 'Undo',
        onAction: async () => {
          await undo();
        },
      },
    });
  };

  const handleDuplicate = async (routine: TableRecord<'routines'>) => {
    try {
      const copy = await duplicateRoutine(routine);
      pushToast({ variant: 'success', message: ROUTINE_COPY.duplicatedToast(copy.name) });
      updateSearch({ selected: copy.id });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not duplicate routine.',
      });
    }
  };

  const handleConfirmFolderDialog = async () => {
    if (folderDialog.kind === 'rename') {
      const to = folderDialog.draft.trim();
      if (!to || to === folderDialog.from) {
        setFolderDialog({ kind: 'closed' });
        return;
      }
      try {
        const { undo } = await renameRoutineFolder(routines ?? [], folderDialog.from, to);
        if (folder === folderDialog.from) {
          updateSearch({ folder: to });
        }
        setFolderDialog({ kind: 'closed' });
        pushToast({
          variant: 'undo',
          message: ROUTINE_COPY.folderRenamedToast(folderDialog.from, to),
          action: {
            label: 'Undo',
            onAction: async () => {
              await undo();
            },
          },
        });
      } catch (err) {
        pushToast({
          variant: 'error',
          message: err instanceof Error ? err.message : 'Could not rename folder.',
        });
      }
    } else if (folderDialog.kind === 'move') {
      const to = folderDialog.draft.trim();
      try {
        const { undo } = await moveRoutineToFolder(folderDialog.routine, to);
        setFolderDialog({ kind: 'closed' });
        pushToast({
          variant: 'undo',
          message: ROUTINE_COPY.folderMovedToast(folderDialog.routine.name, to),
          action: {
            label: 'Undo',
            onAction: async () => {
              await undo();
            },
          },
        });
      } catch (err) {
        pushToast({
          variant: 'error',
          message: err instanceof Error ? err.message : 'Could not move routine.',
        });
      }
    }
  };

  const listPane = (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <TextField
          label="Search routines"
          value={query}
          placeholder="Search routines or exercises…"
          onChange={(val) => {
            updateSearch({ q: val || undefined });
          }}
          className="flex-1"
        />
      </div>

      {/* Folder filter chips (PG-7: All + non-empty active routine folders) */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Folders">
        <ToggleButton
          isSelected={folder === ''}
          onChange={() => {
            updateSearch({ folder: undefined });
          }}
        >
          All
        </ToggleButton>
        {folders.map((f) => (
          <ToggleButton
            key={f}
            isSelected={folder === f}
            onChange={(selected) => {
              updateSearch({ folder: selected ? f : undefined });
            }}
          >
            {f}
          </ToggleButton>
        ))}
        {folder ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              setFolderDialog({ kind: 'rename', from: folder, draft: folder });
            }}
          >
            Rename folder
          </Button>
        ) : null}
        <ToggleButton
          isSelected={showArchived}
          onChange={(selected) => {
            updateSearch({ archived: selected ? true : undefined });
          }}
        >
          Archived
        </ToggleButton>
      </div>

      {routines === undefined ? (
        <div className="flex flex-col gap-2">
          <LoadingSkeleton className="h-24 w-full" label="Loading routines" />
          <LoadingSkeleton className="h-24 w-full" label="Loading routines" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            routines.length === 0 ? ROUTINE_COPY.emptyTitle : 'No routines match these filters'
          }
          description={
            routines.length === 0
              ? ROUTINE_COPY.emptyDescription
              : 'Try clearing the search or picking another folder.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="primary"
                leadingIcon={<Plus className="h-4 w-4" />}
                onPress={() => {
                  void navigate({ to: '/train/routines/$id', params: { id: 'new' } });
                }}
              >
                {ROUTINE_COPY.newRoutine}
              </Button>
              <Link
                to="/train/programs"
                className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-4 text-[length:var(--text-sm)] font-semibold text-fg no-underline hover:bg-surface-interactive-hover"
              >
                {ROUTINE_COPY.browseTemplates}
              </Link>
            </div>
          }
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {filtered.map((routine) => {
            const readOnly = isReadOnlyRecord('routines', routine);
            const isSelected = !creatingOnDesktop && selectedRoutine?.id === routine.id;
            const estimateSec = estimateRoutineDurationSec(routine.exercises, {
              restFor: restForSlot,
            });
            const estimateText =
              estimateSec !== null
                ? ROUTINE_ESTIMATE_COPY.aboutDuration(formatDuration(estimateSec, 'summary'))
                : null;
            const snippet = routine.exercises
              .slice(0, 4)
              .map((s) => exercisesById.get(s.exerciseId)?.name ?? s.exerciseId.replace(/^fx:/, ''))
              .join(' · ');

            return (
              <li
                key={routine.id}
                // The selected routine (desktop editor) gets the accent border plus a 2 px ring, so the
                // cue is the frame's weight as well as its colour.
                className={`flex flex-col rounded-[var(--radius-md)] border bg-surface-raised ${
                  isSelected ? 'border-accent outline-1 outline-accent' : 'border-line-subtle'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingOnDesktop(false);
                      updateSearch({ selected: routine.id });
                    }}
                    className={`flex min-h-[52px] min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-t-[var(--radius-md)] border-0 bg-transparent px-3 pt-2.5 pb-2 text-left ${INTERACTIVE}`}
                  >
                    <span className="break-words text-[length:var(--text-base)] font-bold leading-snug text-fg">
                      {routine.name}
                    </span>
                    <span className="text-[length:var(--text-sm)] text-fg-muted tabular-nums">
                      {routine.exercises.length}{' '}
                      {routine.exercises.length === 1 ? 'exercise' : 'exercises'}
                      {estimateText ? ` · ${estimateText}` : ''}
                      {routine.folder ? ` · ${routine.folder}` : ''}
                      {routine.archived ? ' · Archived' : ''}
                    </span>
                    {snippet ? (
                      <span className="line-clamp-2 text-[length:var(--text-xs)] text-fg-tertiary">
                        {snippet}
                      </span>
                    ) : null}
                  </button>
                </div>

                {/* One action row under a hairline: Start and Edit as labelled buttons, then the three
                    housekeeping actions as 44 px icon buttons (their accessible names are unchanged). */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-line-subtle px-2 py-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="rounded-[8px]"
                    isDisabled={startingId === routine.id}
                    leadingIcon={<Play className="h-3.5 w-3.5" />}
                    onPress={(e) => {
                      handleStartRoutine(
                        routine,
                        e.target instanceof HTMLElement ? e.target : null,
                      );
                    }}
                  >
                    {activeWorkout ? 'Resume' : 'Start'}
                  </Button>

                  <Link
                    to="/train/routines/$id"
                    params={{ id: routine.id }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[8px] border border-line-control bg-surface-interactive px-3 text-[length:var(--text-sm)] font-semibold text-fg no-underline hover:bg-surface-interactive-hover"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </Link>

                  {!readOnly ? (
                    <div className="ml-auto flex items-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Duplicate"
                        className={ICON_ACTION}
                        onPress={() => {
                          void handleDuplicate(routine);
                        }}
                      >
                        <Copy className="h-[18px] w-[18px]" aria-hidden="true" />
                        <span aria-hidden="true" className={TIP}>
                          Duplicate
                        </span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="Folder"
                        className={ICON_ACTION}
                        onPress={() => {
                          setFolderDialog({
                            kind: 'move',
                            routine,
                            draft: routine.folder,
                          });
                        }}
                      >
                        <FolderPlus className="h-[18px] w-[18px]" aria-hidden="true" />
                        <span aria-hidden="true" className={TIP}>
                          Folder
                        </span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={routine.archived ? 'Unarchive' : 'Archive'}
                        className={ICON_ACTION}
                        onPress={() => {
                          void handleArchiveToggle(routine);
                        }}
                      >
                        {routine.archived ? (
                          <RotateCcw className="h-[18px] w-[18px]" aria-hidden="true" />
                        ) : (
                          <Archive className="h-[18px] w-[18px]" aria-hidden="true" />
                        )}
                        <span aria-hidden="true" className={TIP}>
                          {routine.archived ? 'Unarchive' : 'Archive'}
                        </span>
                      </Button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  const editorPane = (
    <div className="hidden lg:block">
      {creatingOnDesktop || selectedRoutine ? (
        <RoutineEditorView
          existing={creatingOnDesktop ? null : selectedRoutine}
          existingFolders={folders}
          activeWorkoutId={activeWorkout?.id ?? null}
          onSaved={(saved) => {
            setCreatingOnDesktop(false);
            updateSearch({ selected: saved.id });
          }}
          onStart={(r, opener) => {
            handleStartRoutine(r, opener);
          }}
          onResume={(id) => {
            void navigate({ to: '/train/workout/$id', params: { id } });
          }}
          {...(creatingOnDesktop
            ? {
                onCancel: () => {
                  setCreatingOnDesktop(false);
                },
              }
            : {})}
        />
      ) : (
        <EmptyState
          title="Select a routine"
          description="Pick a routine from the list to edit it and inspect its session volume, or create a new one."
        />
      )}
    </div>
  );

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <div className="flex items-center gap-2">
          <Link
            to="/train"
            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            <span>Train</span>
          </Link>
          <h1 className={PAGE_TITLE}>Routines</h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            leadingIcon={<Plus className="h-4 w-4" />}
            onPress={() => {
              if (
                typeof window !== 'undefined' &&
                typeof window.matchMedia === 'function' &&
                window.matchMedia('(min-width: 1024px)').matches
              ) {
                setCreatingOnDesktop(true);
              } else {
                void navigate({ to: '/train/routines/$id', params: { id: 'new' } });
              }
            }}
          >
            {ROUTINE_COPY.newRoutine}
          </Button>
        </div>
      </header>

      <div className="p-4 lg:p-6">
        <SplitPane
          variant="sidebar-detail"
          className="lg:grid-cols-[340px_minmax(0,1fr)]"
          primary={listPane}
          secondary={editorPane}
        />
      </div>

      <StartRoutineSheet
        isOpen={startSheetState.open}
        onOpenChange={(open) => {
          setStartSheetState((prev) => ({ ...prev, open }));
        }}
        routine={startSheetState.routine}
        readiness={startSheetState.readiness}
        opener={startSheetState.opener}
        onStarted={(workout) => {
          void navigate({ to: '/train/workout/$id', params: { id: workout.id } });
        }}
        onError={(err) => {
          pushToast({
            variant: 'error',
            message: err instanceof Error ? err.message : PROGRAM_COPY.couldNotStartWorkout,
          });
        }}
      />

      {readinessPrompt}

      <ModalDialog
        isOpen={folderDialog.kind !== 'closed'}
        onOpenChange={(open) => {
          if (!open) setFolderDialog({ kind: 'closed' });
        }}
        title={folderDialog.kind === 'rename' ? 'Rename folder' : 'Move to folder'}
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setFolderDialog({ kind: 'closed' });
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onPress={() => {
                void handleConfirmFolderDialog();
              }}
            >
              Save
            </Button>
          </>
        }
      >
        {folderDialog.kind !== 'closed' ? (
          <div className="flex flex-col gap-3">
            <TextField
              label="Folder name"
              value={folderDialog.draft}
              maxLength={NAME_MAX}
              placeholder={
                folderDialog.kind === 'move' ? 'Leave blank for ungrouped' : 'New folder name'
              }
              onChange={(val) => {
                setFolderDialog((prev) =>
                  prev.kind === 'closed' ? prev : { ...prev, draft: val.slice(0, NAME_MAX) },
                );
              }}
            />
            {folderDialog.kind === 'move' && folders.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {folders.map((f) => (
                  <Button
                    key={f}
                    variant={folderDialog.draft === f ? 'soft' : 'ghost'}
                    size="sm"
                    onPress={() => {
                      setFolderDialog((prev) =>
                        prev.kind === 'move' ? { ...prev, draft: f } : prev,
                      );
                    }}
                  >
                    {f}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
