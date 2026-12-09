/**
 * Settings > Gyms & equipment section (`id: 'equipment'`, PRD PG-8, TR-6; B6a deliverables 17 & 21,
 * `screens/account-settings-data.md` §4, `content.md` §6).
 *
 * - Gym profiles (1–5, one active): add from preset, rename (1–40 chars), edit via
 *   `GymEquipmentChecklist`, Set as active, Delete gym (disabled on last gym; deleting active
 *   activates the first remaining one; Undo restores both). Every change writes via `writeGyms`.
 * - Plate math below gyms (shared across gyms in v1): bars, plates + pairs, collars, dumbbells.
 */
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  BARS_MAX,
  DUMBBELLS_MAX,
  GYM_NAME_MAX,
  GYMS_MAX,
  PLATES_MAX,
  type Bar,
  type EquipmentProfile,
  type GymProfile,
  type MassUnit,
} from '@castiron/core/schema';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import {
  GYM_PRESET_IDS,
  gymFromPreset,
  presetOf,
  type GymLike,
  type GymPresetId,
} from '@castiron/core/training';
import { getSettings, put, useSettings } from '@/db';
import { formatMeasureMass } from '@/lib/format';
import { Button, IconButton } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { ActionMenu, type ActionMenuItem } from '@/ui/Menu';
import { NumberField } from '@/ui/NumberField';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { GymEquipmentChecklist } from '../components/GymEquipmentChecklist';
import { APPARATUS_LABELS, GYM_COPY, GYM_EQUIPMENT_LABELS, GYM_PRESET_LABELS } from '../copy';
import { useGyms } from '../gyms';
import { writeGyms } from '../gymWrite';

function summarizeGymKit(gym: GymProfile): string {
  const preset = presetOf(gym);
  if (preset !== null) return GYM_PRESET_LABELS[preset];
  const labels = [
    ...gym.equipment.map((e) => GYM_EQUIPMENT_LABELS[e]),
    ...gym.apparatus.map((a) => APPARATUS_LABELS[a]),
  ];
  return labels.length > 0 ? labels.join(', ') : GYM_PRESET_LABELS.bodyweight;
}

export function EquipmentSettingsSection() {
  const settings = useSettings();
  const { gyms, active } = useGyms();
  const massUnit: MassUnit = settings.units.mass;
  const sep = decimalSeparatorFor();

  const [selectedGymId, setSelectedGymId] = useState<string>(active.id);
  const selectedGym = gyms.list.find((g) => g.id === selectedGymId) ?? active;

  const [gymNameDraft, setGymNameDraft] = useState<string>(selectedGym.name);
  const [gymNameError, setGymNameError] = useState<string | null>(null);

  // Plate math local form state for adding bars, plates, collars, dumbbells.
  const [newBarName, setNewBarName] = useState('');
  const [newBarWeight, setNewBarWeight] = useState('');
  const [newPlateWeight, setNewPlateWeight] = useState('');
  const [newPlatePairs, setNewPlatePairs] = useState(2);
  const [collarText, setCollarText] = useState(
    settings.equipment.collars ? String(settings.equipment.collars.value) : '',
  );
  const [newDumbbellWeight, setNewDumbbellWeight] = useState('');
  const [plateError, setPlateError] = useState<string | null>(null);

  const gymSyncKey = `${selectedGym.id}:${selectedGym.name}`;
  const [prevGymSyncKey, setPrevGymSyncKey] = useState(gymSyncKey);
  if (prevGymSyncKey !== gymSyncKey) {
    setPrevGymSyncKey(gymSyncKey);
    setGymNameDraft(selectedGym.name);
    setGymNameError(null);
  }

  const collarSyncKey = settings.equipment.collars
    ? `${String(settings.equipment.collars.value)}:${settings.equipment.collars.unit}`
    : 'none';
  const [prevCollarSyncKey, setPrevCollarSyncKey] = useState(collarSyncKey);
  if (prevCollarSyncKey !== collarSyncKey) {
    setPrevCollarSyncKey(collarSyncKey);
    setCollarText(
      settings.equipment.collars
        ? new Intl.NumberFormat(undefined, { useGrouping: false, maximumFractionDigits: 2 }).format(
            settings.equipment.collars.value,
          )
        : '',
    );
  }

  // --- Gym profile handlers (all via `writeGyms`) ---

  const canAddGym = gyms.list.length < GYMS_MAX;
  const canDeleteSelected = gyms.list.length > 1;

  const presetMenuItems: readonly ActionMenuItem[] = GYM_PRESET_IDS.map((id) => ({
    id,
    label: GYM_PRESET_LABELS[id],
  }));

  const readLatestGyms = async () => {
    const latest = (await getSettings()).gyms;
    return latest.list.length > 0 ? latest : gyms;
  };

  const handleAddGymFromPreset = async (presetId: GymPresetId) => {
    const latest = await readLatestGyms();
    if (latest.list.length >= GYMS_MAX) return;
    const created = gymFromPreset(presetId, {
      id: crypto.randomUUID(),
      name: GYM_PRESET_LABELS[presetId],
    });
    await writeGyms({
      activeId: latest.activeId,
      list: [...latest.list, created],
    });
    setSelectedGymId(created.id);
    pushToast({ variant: 'success', message: `Added ${created.name}` });
  };

  const handleRenameSelected = async () => {
    const trimmed = gymNameDraft.trim();
    if (trimmed.length === 0) {
      setGymNameError(GYM_COPY.emptyNameError);
      return;
    }
    if (trimmed.length > GYM_NAME_MAX) {
      setGymNameError(`Gym name can be at most ${String(GYM_NAME_MAX)} characters.`);
      return;
    }
    setGymNameError(null);
    const latest = await readLatestGyms();
    const target = latest.list.find((g) => g.id === selectedGym.id);
    if (!target || trimmed === target.name) return;
    await writeGyms({
      ...latest,
      list: latest.list.map((g) => (g.id === selectedGym.id ? { ...g, name: trimmed } : g)),
    });
  };

  const handleChecklistChange = async (nextKit: GymLike) => {
    const latest = await readLatestGyms();
    await writeGyms({
      ...latest,
      list: latest.list.map((g) =>
        g.id === selectedGym.id
          ? { ...g, equipment: [...nextKit.equipment], apparatus: [...nextKit.apparatus] }
          : g,
      ),
    });
  };

  const handleSetActive = async (gymId: string) => {
    const latest = await readLatestGyms();
    await writeGyms({
      ...latest,
      activeId: gymId,
    });
  };

  const handleDeleteSelected = async () => {
    const latest = await readLatestGyms();
    if (latest.list.length <= 1) return;
    const snapshotBefore = latest;
    const target = latest.list.find((g) => g.id === selectedGym.id);
    const deletedName = target?.name ?? selectedGym.name;
    const remaining = latest.list.filter((g) => g.id !== selectedGym.id);
    const nextActiveId =
      latest.activeId === selectedGym.id ? (remaining[0]?.id ?? latest.activeId) : latest.activeId;

    await writeGyms({
      activeId: nextActiveId,
      list: remaining,
    });
    setSelectedGymId(remaining[0]?.id ?? nextActiveId);

    pushToast({
      variant: 'undo',
      message: GYM_COPY.deletedGym(deletedName),
      action: {
        label: 'Undo',
        onAction: async () => {
          await writeGyms(snapshotBefore);
          setSelectedGymId(selectedGym.id);
        },
      },
    });
  };

  // --- Plate math equipment handlers ---

  const updateEquipment = async (updater: (eq: EquipmentProfile) => EquipmentProfile) => {
    const current = await getSettings();
    await put('settings', {
      ...current,
      equipment: updater(current.equipment),
    });
  };

  const handleAddBar = async () => {
    const trimmed = newBarName.trim();
    const parsed = parseDecimal(newBarWeight, { decimalSeparator: sep, allowNegative: false });
    if (!trimmed || !parsed.ok) {
      setPlateError('Enter a bar name and weight (0 or more).');
      return;
    }
    const currentEq = (await getSettings()).equipment;
    if (currentEq.bars.length >= BARS_MAX) {
      setPlateError(`You can keep up to ${String(BARS_MAX)} bars.`);
      return;
    }
    setPlateError(null);
    const nextBar: Bar = {
      id: crypto.randomUUID(),
      name: trimmed.slice(0, 200),
      weight: { value: parsed.value, unit: massUnit },
    };
    await updateEquipment((eq) => ({
      ...eq,
      bars: [...eq.bars, nextBar],
    }));
    setNewBarName('');
    setNewBarWeight('');
  };

  const handleRemoveBar = async (barId: string) => {
    await updateEquipment((eq) => ({
      ...eq,
      bars: eq.bars.filter((b) => b.id !== barId),
    }));
  };

  const handleUpdatePlatePairs = async (index: number, pairs: number) => {
    const clamped = Math.max(0, Math.min(50, Math.round(pairs)));
    await updateEquipment((eq) => ({
      ...eq,
      plates: eq.plates.map((p, i) => (i === index ? { ...p, pairs: clamped } : p)),
    }));
  };

  const handleAddPlate = async () => {
    const parsed = parseDecimal(newPlateWeight, { decimalSeparator: sep, allowNegative: false });
    if (!parsed.ok || parsed.value <= 0) {
      setPlateError('Enter a positive plate weight.');
      return;
    }
    const currentEq = (await getSettings()).equipment;
    if (currentEq.plates.length >= PLATES_MAX) {
      setPlateError(`You can keep up to ${String(PLATES_MAX)} plate sizes.`);
      return;
    }
    setPlateError(null);
    await updateEquipment((eq) => ({
      ...eq,
      plates: [
        ...eq.plates,
        {
          weight: { value: parsed.value, unit: massUnit },
          pairs: Math.max(0, Math.min(50, newPlatePairs)),
        },
      ],
    }));
    setNewPlateWeight('');
  };

  const handleRemovePlate = async (index: number) => {
    await updateEquipment((eq) => ({
      ...eq,
      plates: eq.plates.filter((_, i) => i !== index),
    }));
  };

  const handleSaveCollar = async () => {
    if (collarText.trim().length === 0) {
      setPlateError(null);
      await updateEquipment((eq) => ({ ...eq, collars: null }));
      return;
    }
    const parsed = parseDecimal(collarText, { decimalSeparator: sep, allowNegative: false });
    if (!parsed.ok || parsed.value < 0) {
      setPlateError('Enter a collar weight of 0 or more, or leave blank.');
      return;
    }
    setPlateError(null);
    await updateEquipment((eq) => ({
      ...eq,
      collars: { value: parsed.value, unit: massUnit },
    }));
  };

  const handleAddDumbbell = async () => {
    const parsed = parseDecimal(newDumbbellWeight, { decimalSeparator: sep, allowNegative: false });
    if (!parsed.ok || parsed.value <= 0) {
      setPlateError('Enter a positive dumbbell weight.');
      return;
    }
    const currentEq = (await getSettings()).equipment;
    if (currentEq.dumbbells.length >= DUMBBELLS_MAX) {
      setPlateError(`You can keep up to ${String(DUMBBELLS_MAX)} dumbbell weights.`);
      return;
    }
    setPlateError(null);
    await updateEquipment((eq) => ({
      ...eq,
      dumbbells: [...eq.dumbbells, { value: parsed.value, unit: massUnit }],
    }));
    setNewDumbbellWeight('');
  };

  const handleRemoveDumbbell = async (index: number) => {
    await updateEquipment((eq) => ({
      ...eq,
      dumbbells: eq.dumbbells.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Gyms list (PG-8) */}
      <Card
        title="Gyms"
        headerAction={
          canAddGym ? (
            <ActionMenu
              trigger={
                <Button variant="primary" size="sm" leadingIcon={<Plus className="h-4 w-4" />}>
                  {GYM_COPY.addGym}
                </Button>
              }
              items={presetMenuItems}
              onAction={(id) => {
                void handleAddGymFromPreset(id as GymPresetId);
              }}
            />
          ) : (
            <Button variant="secondary" size="sm" isDisabled>
              {GYM_COPY.addGym}
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-3">
          {!canAddGym ? (
            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
              {GYM_COPY.maxGymsDisabled}
            </p>
          ) : null}

          <ul
            aria-label="Gym profiles"
            className="m-0 flex list-none flex-col divide-y divide-line-subtle overflow-hidden rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-0"
          >
            {gyms.list.map((gym) => {
              const isActive = gym.id === active.id;
              const isSelected = gym.id === selectedGym.id;
              return (
                <li key={gym.id}>
                  <button
                    type="button"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      setSelectedGymId(gym.id);
                    }}
                    className={`flex min-h-[56px] w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors cursor-pointer ${isSelected ? 'bg-surface-selected' : 'hover:bg-surface-interactive'}`}
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words text-[length:var(--text-base)] font-semibold text-fg">
                          {gym.name}
                        </span>
                        {isActive ? (
                          <span className="rounded-[var(--radius-full)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-semibold text-accent-text">
                            {GYM_COPY.activeBadge}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[length:var(--text-xs)] text-fg-muted">
                        {summarizeGymKit(gym)}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Card>

      {/* Selected Gym editor */}
      <Card title={`Edit ${selectedGym.name}`}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-2">
            <TextField
              label={GYM_COPY.nameLabel}
              value={gymNameDraft}
              maxLength={GYM_NAME_MAX}
              onChange={(val) => {
                setGymNameDraft(val);
                if (gymNameError) setGymNameError(null);
              }}
              onBlur={() => {
                void handleRenameSelected();
              }}
              {...(gymNameError ? { errorMessage: gymNameError } : {})}
              className="min-w-[200px] flex-1"
            />
            <Button
              variant="secondary"
              onPress={() => {
                void handleRenameSelected();
              }}
            >
              Save name
            </Button>
          </div>

          <GymEquipmentChecklist
            value={selectedGym}
            onChange={(next) => {
              void handleChecklistChange(next);
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
            {selectedGym.id !== active.id ? (
              <Button
                variant="primary"
                size="sm"
                onPress={() => {
                  void handleSetActive(selectedGym.id);
                }}
              >
                {GYM_COPY.setAsActive}
              </Button>
            ) : (
              <span className="text-[length:var(--text-sm)] font-medium text-accent-text">
                {GYM_COPY.activeBadge} gym
              </span>
            )}

            <div className="flex flex-col items-end gap-0.5">
              <Button
                variant="ghost"
                size="sm"
                isDisabled={!canDeleteSelected}
                leadingIcon={<Trash2 className="h-4 w-4 text-danger-text" />}
                onPress={() => {
                  void handleDeleteSelected();
                }}
              >
                {GYM_COPY.deleteGym}
              </Button>
              {!canDeleteSelected ? (
                <span className="text-[length:var(--text-xs)] text-fg-muted">
                  {GYM_COPY.lastGymDisabled}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      {/* Plate math inventory (TR-6, shared across gyms in v1) */}
      <Card title="Plate math inventory">
        <div className="flex flex-col gap-5">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Used by the plate calculator and warm-up generator across your gyms.
          </p>

          {plateError ? (
            <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
              {plateError}
            </p>
          ) : null}

          {/* Bars */}
          <div className="flex flex-col gap-2">
            <h3 className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">Bars</h3>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {settings.equipment.bars.map((bar) => (
                <li
                  key={bar.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken px-3 py-2"
                >
                  <span className="text-[length:var(--text-sm)] text-fg">
                    {bar.name} · <strong>{formatMeasureMass(bar.weight)}</strong>
                  </span>
                  <IconButton
                    aria-label={`Remove ${bar.name}`}
                    onPress={() => {
                      void handleRemoveBar(bar.id);
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-danger-text" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <TextField
                label="Bar name"
                value={newBarName}
                onChange={setNewBarName}
                placeholder="e.g. Women's bar"
                className="min-w-[140px] flex-1"
              />
              <TextField
                label={`Weight (${massUnit})`}
                inputMode="decimal"
                value={newBarWeight}
                onChange={setNewBarWeight}
                placeholder={massUnit === 'kg' ? '15' : '35'}
                className="w-28"
              />
              <Button
                variant="secondary"
                onPress={() => {
                  void handleAddBar();
                }}
              >
                Add bar
              </Button>
            </div>
          </div>

          {/* Plates */}
          <div className="flex flex-col gap-2 border-t border-line-subtle pt-4">
            <h3 className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">
              Plates (pairs owned)
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {settings.equipment.plates.map((plate, index) => (
                <li
                  key={`${String(plate.weight.value)}-${plate.weight.unit}-${String(index)}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken px-3 py-2"
                >
                  <span className="min-w-16 text-[length:var(--text-sm)] font-semibold text-fg">
                    {formatMeasureMass(plate.weight)}
                  </span>
                  <NumberField
                    label={`Pairs of ${formatMeasureMass(plate.weight)} plates`}
                    variant="inline"
                    value={plate.pairs}
                    onChange={(val) => {
                      void handleUpdatePlatePairs(index, val);
                    }}
                    minValue={0}
                    maxValue={50}
                    step={1}
                    unit="pairs"
                    formatOptions={{ useGrouping: false }}
                    className="w-44"
                  />
                  <IconButton
                    aria-label={`Remove ${formatMeasureMass(plate.weight)} plate`}
                    onPress={() => {
                      void handleRemovePlate(index);
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-danger-text" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-2">
              <TextField
                label={`Plate weight (${massUnit})`}
                inputMode="decimal"
                value={newPlateWeight}
                onChange={setNewPlateWeight}
                placeholder={massUnit === 'kg' ? '0.5' : '1.25'}
                className="w-32"
              />
              <NumberField
                label="Pairs"
                value={newPlatePairs}
                onChange={setNewPlatePairs}
                minValue={0}
                maxValue={50}
                step={1}
                formatOptions={{ useGrouping: false }}
                // w-40 clears the side-by-side width (90px + 4rem) at 100% text and, unlike w-44, keeps Plate
                // weight and Pairs on one line at 390 px with the iPhone's 17 px root (LG-1 fix round).
                className="w-40"
              />
              <Button
                variant="secondary"
                onPress={() => {
                  void handleAddPlate();
                }}
              >
                Add plate
              </Button>
            </div>
          </div>

          {/* Collars */}
          <div className="flex flex-wrap items-end gap-2 border-t border-line-subtle pt-4">
            <TextField
              label={`Collar weight each (${massUnit}, optional)`}
              inputMode="decimal"
              value={collarText}
              onChange={setCollarText}
              placeholder="0"
              description="Leave blank if your collars are negligible."
              className="min-w-[180px] flex-1"
            />
            <Button
              variant="secondary"
              onPress={() => {
                void handleSaveCollar();
              }}
            >
              Save collars
            </Button>
          </div>

          {/* Dumbbells */}
          <div className="flex flex-col gap-2 border-t border-line-subtle pt-4">
            <h3 className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">
              Available dumbbells (optional)
            </h3>
            {settings.equipment.dumbbells.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {settings.equipment.dumbbells.map((dbWeight, index) => (
                  <Button
                    key={`${String(dbWeight.value)}-${dbWeight.unit}-${String(index)}`}
                    variant="secondary"
                    size="sm"
                    aria-label={`Remove ${formatMeasureMass(dbWeight)} dumbbell`}
                    onPress={() => {
                      void handleRemoveDumbbell(index);
                    }}
                  >
                    {formatMeasureMass(dbWeight)} ×
                  </Button>
                ))}
              </div>
            ) : (
              <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                No specific dumbbell weights listed. Exercises use their default increment.
              </p>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <TextField
                label={`Dumbbell weight (${massUnit})`}
                inputMode="decimal"
                value={newDumbbellWeight}
                onChange={setNewDumbbellWeight}
                placeholder={massUnit === 'kg' ? '12.5' : '25'}
                className="w-36"
              />
              <Button
                variant="secondary"
                onPress={() => {
                  void handleAddDumbbell();
                }}
              >
                Add dumbbell
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
