/**
 * Controlled equipment & apparatus checklist for a gym profile (PRD PG-8, B6a deliverable 21).
 *
 * Exported from `features/training/index.ts` so B6b-1's onboarding step reuses it directly.
 * Always emits canonical enum order via `canonicalGym`.
 */
import { APPARATUS, GYM_EQUIPMENT, type Apparatus, type GymEquipment } from '@castiron/core/schema';
import {
  GYM_PRESETS,
  GYM_PRESET_IDS,
  canonicalGym,
  type GymLike,
  type GymPresetId,
} from '@castiron/core/training';
import { ActionMenu, type ActionMenuItem } from '@/ui/Menu';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Switch';
import { APPARATUS_LABELS, GYM_COPY, GYM_EQUIPMENT_LABELS, GYM_PRESET_LABELS } from '../copy';

export interface GymEquipmentChecklistProps {
  readonly value: GymLike;
  readonly onChange: (next: GymLike) => void;
  readonly isDisabled?: boolean;
  /** Show the "Start from a preset" shortcut menu (default `true`). */
  readonly showPresetShortcut?: boolean;
  readonly className?: string;
}

export function GymEquipmentChecklist({
  value,
  onChange,
  isDisabled = false,
  showPresetShortcut = true,
  className = '',
}: GymEquipmentChecklistProps) {
  const equipmentSet = new Set<GymEquipment>(value.equipment);
  const apparatusSet = new Set<Apparatus>(value.apparatus);

  const toggleEquipment = (item: GymEquipment, selected: boolean) => {
    const nextEquipment = selected
      ? [...value.equipment, item]
      : value.equipment.filter((e) => e !== item);
    onChange(canonicalGym({ equipment: nextEquipment, apparatus: [...value.apparatus] }));
  };

  const toggleApparatus = (item: Apparatus, selected: boolean) => {
    const nextApparatus = selected
      ? [...value.apparatus, item]
      : value.apparatus.filter((a) => a !== item);
    onChange(canonicalGym({ equipment: [...value.equipment], apparatus: nextApparatus }));
  };

  const applyPreset = (presetId: GymPresetId) => {
    const preset = GYM_PRESETS[presetId];
    onChange(
      canonicalGym({
        equipment: [...preset.equipment],
        apparatus: [...preset.apparatus],
      }),
    );
  };

  const presetItems: readonly ActionMenuItem[] = GYM_PRESET_IDS.map((id) => ({
    id,
    label: GYM_PRESET_LABELS[id],
  }));

  return (
    <div className={`flex flex-col gap-4 ${className}`.trim()}>
      {showPresetShortcut ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {GYM_COPY.bodyweightNote}
          </p>
          <ActionMenu
            trigger={
              <Button variant="secondary" size="sm" isDisabled={isDisabled}>
                {GYM_COPY.startFromPreset}
              </Button>
            }
            items={presetItems}
            onAction={(id) => {
              applyPreset(id as GymPresetId);
            }}
          />
        </div>
      ) : (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{GYM_COPY.bodyweightNote}</p>
      )}

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase">
          Equipment
        </legend>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {GYM_EQUIPMENT.map((item) => (
            <Checkbox
              key={item}
              isSelected={equipmentSet.has(item)}
              isDisabled={isDisabled}
              onChange={(selected) => {
                toggleEquipment(item, selected);
              }}
            >
              {GYM_EQUIPMENT_LABELS[item]}
            </Checkbox>
          ))}
        </div>
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase">
          Fixed stations
        </legend>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {APPARATUS.map((item) => (
            <Checkbox
              key={item}
              isSelected={apparatusSet.has(item)}
              isDisabled={isDisabled}
              onChange={(selected) => {
                toggleApparatus(item, selected);
              }}
            >
              {APPARATUS_LABELS[item]}
            </Checkbox>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
