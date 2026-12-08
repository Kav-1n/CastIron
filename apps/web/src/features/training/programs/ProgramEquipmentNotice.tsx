/**
 * Program equipment-fit notice (PRD PG-8; B6b-1 deliverable 6; `screens/train.md` Routes 1 & 5).
 *
 * Shown when a program has routine slots the active gym cannot do:
 * - On `/train` hub: hidden if `activeGym.id` is in `program.schemeState.hiddenGymNotices`,
 *   reappears when switching to another gym, offers `Adapt program`, `Not now`, and `See changes`.
 * - On `/train/programs/$id` (`showEvenIfHidden: true`): always offered whenever slots don't fit,
 *   even after `Not now`.
 */
import { useMemo, useState } from 'react';
import type { TableRecord } from '@castiron/core/schema';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { pushToast } from '@/ui/Toast';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { PG8_PROGRAM_COPY } from '../progression/copy';
import { adaptProgramForGym, hideProgramGymNotice } from './actions';
import { previewProgramAdaptForGym } from './adapt';
import { readHiddenGymNotices } from './schedule';

export interface ProgramEquipmentNoticeProps {
  readonly program: TableRecord<'programs'>;
  readonly routinesById: ReadonlyMap<string, TableRecord<'routines'>>;
  /** True on `/train/programs/$id` so Adapt program remains reachable after `Not now`. */
  readonly showEvenIfHidden?: boolean;
}

export function ProgramEquipmentNotice({
  program,
  routinesById,
  showEvenIfHidden = false,
}: ProgramEquipmentNoticeProps) {
  const { gyms, active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const [showChanges, setShowChanges] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hiddenIds = useMemo(() => readHiddenGymNotices(program.schemeState), [program.schemeState]);
  const isHiddenForGym = !showEvenIfHidden && hiddenIds.includes(activeGym.id);

  const preview = useMemo(
    () => previewProgramAdaptForGym(program, routinesById, activeGym, lookup),
    [activeGym, lookup, program, routinesById],
  );

  if (isHiddenForGym || preview.unfittingSlotCount === 0) {
    return null;
  }

  const handleAdapt = async () => {
    if (adapting) return;
    setAdapting(true);
    setErrorMsg(null);
    try {
      const res = await adaptProgramForGym(program, routinesById, activeGym);
      if (!res.ok) {
        setErrorMsg(res.reason);
        return;
      }
      pushToast({
        variant: 'undo',
        message: PG8_PROGRAM_COPY.adaptedProgramToast(program.name, activeGym.name, res.swapsCount),
        action: {
          label: 'Undo',
          onAction: async () => {
            await res.undo();
          },
        },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not adapt program.');
    } finally {
      setAdapting(false);
    }
  };

  const handleNotNow = async () => {
    await hideProgramGymNotice(program, activeGym.id);
  };

  const multiGym = gyms.list.length >= 2;

  return (
    <div className="flex flex-col gap-2">
      <Banner
        variant="info"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              isDisabled={adapting}
              onPress={() => {
                void handleAdapt();
              }}
            >
              {PG8_PROGRAM_COPY.adaptProgram}
            </Button>
            {!showEvenIfHidden ? (
              <Button
                variant="secondary"
                size="sm"
                isDisabled={adapting}
                onPress={() => {
                  void handleNotNow();
                }}
              >
                {PG8_PROGRAM_COPY.notNow}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={showChanges}
              onPress={() => {
                setShowChanges((prev) => !prev);
              }}
            >
              {PG8_PROGRAM_COPY.seeChanges}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-1.5">
          <p className="m-0">
            {PG8_PROGRAM_COPY.programNotice(
              preview.unfittingSlotCount,
              program.name,
              activeGym.name,
            )}
          </p>
          {multiGym ? (
            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
              {PG8_PROGRAM_COPY.programNoticeMultiGym(program.name, activeGym.name)}
            </p>
          ) : null}

          {showChanges ? (
            <div className="mt-1 flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 text-[length:var(--text-xs)]">
              {preview.swaps.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {preview.swaps.map((s) => (
                    <li key={`${s.routineName}:${s.slotKey}`} className="text-fg">
                      <span className="text-fg-muted">{s.routineName}: </span>
                      {PG8_PROGRAM_COPY.swapWithReasonLine(s.fromName, s.toName, s.reason)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {preview.leftOut.length > 0 ? (
                <p className="m-0 text-fg-muted">
                  {PG8_PROGRAM_COPY.leftOutList(activeGym.name, [
                    ...new Set(preview.leftOut.map((item) => item.exerciseName)),
                  ])}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </Banner>

      {errorMsg ? <Banner variant="danger">{errorMsg}</Banner> : null}
    </div>
  );
}
