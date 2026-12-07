/**
 * Multi-add (Add Food): paste or type a list, review every line, fix the ones that need it, then "Add all (n)" logs
 * the valid lines in one write with one Undo. Matching runs on the local search worker (`matchLines`), offline.
 * Each review row can be edited; leaving the field re-parses and re-matches only that line.
 *
 * B5c builds on {@link MultiAddReview} and {@link resolveLines} for its own review step.
 */
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { buildSnapshot } from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { Button, IconButton } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { TextAreaField, TextField } from '@/ui/TextField';
import { announcePolite } from '@/ui/Toast';
import { sectionName, type DiarySection } from '../data';
import { foodDetail } from '../components/FoodRow';
import { getSearchClient, type FoodHit } from '../search/client';
import {
  MULTI_ADD_HELPER,
  MULTI_ADD_TEXT,
  UNIT_MISMATCH_TEXT,
  choiceFor,
  noMatchText,
  parseLine,
  splitMultiAdd,
} from './multiAdd';

export interface ReviewLine {
  readonly key: string;
  readonly text: string;
  /** The text the match was made from; editing makes them differ until the line is re-matched. */
  readonly resolvedText: string;
  readonly snapshot: NutritionSnapshot | null;
  readonly error: string | null;
}

let lineSeq = 0;

function lineFrom(text: string, hit: FoodHit | null): ReviewLine {
  lineSeq += 1;
  const key = `line-${String(lineSeq)}`;
  const parsed = parseLine(text);
  if (parsed.error)
    return { key, text, resolvedText: text, snapshot: null, error: MULTI_ADD_TEXT[parsed.error] };
  if (!hit)
    return { key, text, resolvedText: text, snapshot: null, error: noMatchText(parsed.query) };
  const choice = choiceFor(hit.food, parsed);
  const snapshot = choice ? buildSnapshot(hit.food, choice) : null;
  return snapshot
    ? { key, text, resolvedText: text, snapshot, error: null }
    : { key, text, resolvedText: text, snapshot: null, error: UNIT_MISMATCH_TEXT };
}

/** Parses and matches lines on the local search worker. Lines that fail to parse are not sent. */
export async function resolveLines(texts: readonly string[]): Promise<ReviewLine[]> {
  const parsed = texts.map(parseLine);
  const queries = parsed.filter((line) => line.error === null).map((line) => line.query);
  const hits = queries.length > 0 ? await getSearchClient().matchLines(queries) : [];
  let next = 0;
  return texts.map((text, index) => {
    if (parsed[index]?.error) return lineFrom(text, null);
    const hit = hits[next] ?? null;
    next += 1;
    return lineFrom(text, hit);
  });
}

export interface MultiAddReviewProps {
  readonly lines: readonly ReviewLine[];
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onChange: (lines: ReviewLine[]) => void;
}

/** The editable review list. Leaving a changed field re-matches that line. */
export function MultiAddReview({ lines, energyUnit, numbersLight, onChange }: MultiAddReviewProps) {
  const latest = useRef(lines);
  useEffect(() => {
    latest.current = lines;
  });

  const rematch = async (key: string, text: string): Promise<void> => {
    const [line] = await resolveLines([text]);
    if (!line) return;
    const updated = latest.current.map((item) => (item.key === key ? { ...line, key } : item));
    onChange(updated);
    announcePolite(
      line.error ? `Line not added yet: ${line.error}` : `Matched ${line.snapshot?.name ?? ''}`,
    );
  };

  return (
    <ol className="flex flex-col gap-3" aria-label="Foods to review">
      {lines.map((line, index) => (
        <li key={line.key} className="flex items-start gap-2" data-testid="multi-add-line">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <TextField
              label={`Line ${String(index + 1)}`}
              value={line.text}
              onChange={(text) => {
                onChange(lines.map((item) => (item.key === line.key ? { ...item, text } : item)));
              }}
              onBlur={() => {
                const current = latest.current.find((item) => item.key === line.key);
                if (current && current.text !== current.resolvedText)
                  void rematch(line.key, current.text);
              }}
              isInvalid={line.error !== null}
              {...(line.error ? { errorMessage: line.error } : {})}
            />
            {line.snapshot ? (
              <p className="text-[length:var(--text-sm)] text-fg-muted">
                <span className="font-medium text-fg">{line.snapshot.name}</span>
                {' · '}
                {foodDetail(line.snapshot, energyUnit, numbersLight)}
              </p>
            ) : null}
          </div>
          <IconButton
            aria-label={`Remove line ${String(index + 1)}`}
            onPress={() => {
              onChange(lines.filter((item) => item.key !== line.key));
            }}
            className="mt-6"
          >
            <X aria-hidden="true" className="size-5" />
          </IconButton>
        </li>
      ))}
    </ol>
  );
}

export interface MultiAddProps {
  readonly sections: readonly DiarySection[];
  readonly sectionId: string | null;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  /** Logs the valid lines; resolve true when saved. */
  readonly onSubmit: (
    snapshots: readonly NutritionSnapshot[],
    sectionId: string | null,
  ) => Promise<boolean>;
  readonly onCancel: () => void;
}

export function MultiAdd({
  sections,
  sectionId,
  energyUnit,
  numbersLight,
  onSubmit,
  onCancel,
}: MultiAddProps) {
  const [text, setText] = useState('');
  const [listError, setListError] = useState<string | null>(null);
  const [lines, setLines] = useState<ReviewLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<string | null>(sectionId ?? sections[0]?.id ?? null);
  const valid = (lines ?? []).filter(
    (line) => line.snapshot !== null && line.error === null && line.text === line.resolvedText,
  );

  const review = async (): Promise<void> => {
    const split = splitMultiAdd(text);
    if (split.error) {
      setListError(MULTI_ADD_TEXT[split.error]);
      return;
    }
    if (split.lines.length === 0) {
      setListError(MULTI_ADD_TEXT.missingFood);
      return;
    }
    setListError(null);
    setBusy(true);
    try {
      const resolved = await resolveLines(split.lines);
      setLines(resolved);
      const problems = resolved.filter((line) => line.error !== null).length;
      announcePolite(
        problems === 0
          ? `${String(resolved.length)} foods ready to add`
          : `${String(resolved.length - problems)} of ${String(resolved.length)} foods ready. ${String(problems)} need a fix.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const addAll = async (): Promise<void> => {
    setBusy(true);
    try {
      const saved = await onSubmit(
        valid.map((line) => line.snapshot as NutritionSnapshot),
        section,
      );
      if (saved) {
        setLines(null);
        setText('');
      }
    } finally {
      setBusy(false);
    }
  };

  if (lines === null) {
    return (
      <div className="flex flex-col gap-3">
        <TextAreaField
          label="Foods"
          description={MULTI_ADD_HELPER}
          rows={5}
          value={text}
          onChange={setText}
          isInvalid={listError !== null}
          {...(listError ? { errorMessage: listError } : {})}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onPress={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isPending={busy}
            isDisabled={text.trim() === ''}
            onPress={() => {
              void review();
            }}
          >
            Review
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <MultiAddReview
        lines={lines}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        onChange={setLines}
      />
      {lines.length > valid.length ? (
        <p className="text-[length:var(--text-sm)] text-fg-muted">
          Lines that need a fix are left out until they match a food.
        </p>
      ) : null}
      {sections.length > 0 ? (
        <Select
          label="Section"
          options={sections.map((item) => ({ id: item.id, label: item.name }))}
          selectedKey={section}
          onSelectionChange={setSection}
        />
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="ghost"
          onPress={() => {
            setText(lines.map((line) => line.text).join('\n'));
            setLines(null);
          }}
        >
          Edit list
        </Button>
        <Button
          variant="primary"
          isPending={busy}
          isDisabled={valid.length === 0}
          aria-label={`Add all (${String(valid.length)}) to ${sectionName(sections, section)}`}
          onPress={() => {
            void addAll();
          }}
        >
          {`Add all (${String(valid.length)})`}
        </Button>
      </div>
    </div>
  );
}
