/**
 * Multi-add (Add Food, FD-8): paste, type or dictate a list, review every line, fix the ones that need it, then
 * "Add all (n)" logs the valid lines in one write with one Undo. Parsing is core's `parseFoodLines` with the locale's
 * decimal separator; matching runs on the local search worker (`matchLines`), offline. Each review row can be edited;
 * leaving the field re-parses and re-matches only that row (a row that now names several foods becomes several rows).
 *
 * B5c builds on {@link MultiAddReview} and {@link resolveLines} for its own review step.
 */
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { CircleHelp, X } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { buildSnapshot, type LoggableFood } from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { FOOD_LINES_MAX, type FoodLineAmount } from '@castiron/core/text';
import { useCatalogStatus } from '@/db';
import { Button, IconButton } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { TextAreaField, TextField } from '@/ui/TextField';
import { announcePolite } from '@/ui/Toast';
import { reviewReadyAnnouncement } from '../ask-ai/copy';
import { sectionName, type DiarySection } from '../data';
import { foodDetail } from '../components/FoodRow';
import { LIBRARY_COPY } from '../library/copy';
import { getSearchClient, type FoodHit, type SearchClient } from '../search/client';
import { catalogNoticeStatus, showCatalogLoadingNotice } from '../search/catalogBanner';
import { CatalogLoadingNotice } from '../search/CatalogLoadingNotice';
import { useCatalogSearchGateFor } from '../search/useCatalogSearchGate';
import {
  MULTI_ADD_HELPER,
  MULTI_ADD_TEXT,
  UNIT_MISMATCH_TEXT,
  choiceFor,
  noMatchText,
  parseMultiAdd,
  type ParsedFood,
  type ParsedLine,
} from './multiAdd';
import { RowSearch } from './RowSearch';
import { ScrollAnchor } from './ScrollAnchor';

export interface ReviewLine {
  readonly key: string;
  readonly text: string;
  /** The text the match was made from; editing makes them differ until the line is re-matched. */
  readonly resolvedText: string;
  readonly snapshot: NutritionSnapshot | null;
  readonly error: string | null;
  /** The parsed food name, for "Search again"; absent on rows the parser rejected. */
  readonly query?: string;
  /** The parsed amount (null: one usual serving); kept when the food is swapped. */
  readonly amount?: FoodLineAmount | null;
  /**
   * Found no match while the food database was loading (CATALOG-NOTICE): once it is ready the review matches the row
   * again, unless it was edited, swapped or removed meanwhile.
   */
  readonly matchedWhileLoading?: boolean;
}

let lineSeq = 0;

function nextKey(): string {
  lineSeq += 1;
  return `line-${String(lineSeq)}`;
}

function problemLine(text: string, error: string): ReviewLine {
  return { key: nextKey(), text, resolvedText: text, snapshot: null, error };
}

function isFood(line: ParsedLine): line is ParsedFood {
  return !('error' in line);
}

/** The row for `food` at the row's parsed amount, or the unit-mismatch problem. */
function withFood(line: ReviewLine, food: LoggableFood): ReviewLine {
  const choice = choiceFor(food, line.amount ?? null);
  const snapshot = choice ? buildSnapshot(food, choice) : null;
  return snapshot
    ? { ...line, snapshot, error: null }
    : { ...line, snapshot: null, error: UNIT_MISMATCH_TEXT };
}

function lineFrom(line: ParsedLine, hit: FoodHit | null): ReviewLine {
  const text = line.source;
  if (!isFood(line)) return problemLine(text, MULTI_ADD_TEXT[line.error]);
  const row: ReviewLine = {
    ...problemLine(text, noMatchText(line.query)),
    query: line.query,
    amount: line.amount,
  };
  return hit ? withFood(row, hit.food) : row;
}

export interface ResolveOptions {
  /** The catalog is loading now: rows that find no match are marked {@link ReviewLine.matchedWhileLoading}. */
  readonly whileLoading?: boolean;
  /** The screen's catalog gate (`useCatalogSearchGateFor`), called right before matching (K65). */
  readonly prepare?: (client: SearchClient) => void;
}

/**
 * Matches parsed lines (from {@link parseMultiAdd}) on the local search worker and builds the review rows. Lines the
 * parser rejected are not sent; they come back as editable rows with D1's copy.
 */
export async function resolveLines(
  lines: readonly ParsedLine[],
  options: ResolveOptions = {},
): Promise<ReviewLine[]> {
  const client = getSearchClient();
  options.prepare?.(client);
  const queries = lines.filter(isFood).map((line) => line.query);
  const hits = queries.length > 0 ? await client.matchLines(queries) : [];
  let next = 0;
  const rows = lines.map((line) => {
    if (!isFood(line)) return lineFrom(line, null);
    const hit = hits[next] ?? null;
    next += 1;
    const row = lineFrom(line, hit);
    return hit === null && options.whileLoading === true
      ? { ...row, matchedWhileLoading: true }
      : row;
  });
  // If the top-1 match couldn't satisfy the requested unit (for example "200 ml milk" hitting a dry/unportioned
  // milk variant first), check the top search results for a matching food that natively supports that unit.
  return Promise.all(
    rows.map(async (row) => {
      if (row.error !== UNIT_MISMATCH_TEXT || !row.query) return row;
      try {
        const alt = await client.search(row.query, { limit: 8 });
        if (!alt) return row;
        for (const hit of alt.hits) {
          if (hit.kind === 'meal') continue;
          const candidate = withFood(row, hit.food);
          if (candidate.snapshot !== null) return candidate;
        }
      } catch {
        // Keep the original row if fallback search fails.
      }
      return row;
    }),
  );
}

/** Re-parses one edited row; it may become several rows, or one row with a list-level problem. */
async function reparse(
  text: string,
  rowsLeft: number,
  locale: string | undefined,
  options: ResolveOptions,
): Promise<ReviewLine[]> {
  const parsed = parseMultiAdd(text, locale);
  if (!parsed.ok) return [problemLine(text, MULTI_ADD_TEXT[parsed.error])];
  if (parsed.lines.length === 0) return [problemLine(text, MULTI_ADD_TEXT.missingFood)];
  if (parsed.lines.length > rowsLeft) return [problemLine(text, MULTI_ADD_TEXT.tooManyItems)];
  return resolveLines(parsed.lines, options);
}

/**
 * Still shows the "No match" it got while the food database was loading: unedited, not swapped (a swap clears the
 * mark), and not matched since. These rows are matched again once the database is ready.
 */
function awaitsLoadedCatalog(line: ReviewLine): boolean {
  return (
    line.matchedWhileLoading === true &&
    line.query !== undefined &&
    line.snapshot === null &&
    line.text === line.resolvedText &&
    line.error === noMatchText(line.query)
  );
}

/** The parsed line a review row was matched from, to match it again unchanged. */
function parsedFrom(line: ReviewLine): ParsedFood {
  return { source: line.resolvedText, query: line.query ?? '', amount: line.amount ?? null };
}

export interface MultiAddReviewProps {
  readonly lines: readonly ReviewLine[];
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly onChange: (lines: ReviewLine[]) => void;
  /** BCP 47 locale for decimal commas; the runtime default when omitted. */
  readonly locale?: string;
  /**
   * B5c: a chip with this text on every row (`AI estimate`). It is also part of each row's accessible name
   * ("Line 1, AI estimate"), and stays after the row is edited. Unset: no chip, the review is unchanged.
   */
  readonly estimateChip?: string;
  /**
   * The page already shows its own "Food database is loading…" banner (Add Food's Quick tab with text in the search
   * box), so the review's notice stays hidden: never two on one screen. Re-matching is unaffected.
   */
  readonly pageNoticeShown?: boolean;
}

/** The editable review list. Leaving a changed field re-matches that row. */
export function MultiAddReview({
  lines,
  energyUnit,
  numbersLight,
  onChange,
  locale,
  estimateChip,
  pageNoticeShown = false,
}: MultiAddReviewProps) {
  const navigate = useNavigate();
  const chipId = useId();
  const latest = useRef(lines);
  useEffect(() => {
    latest.current = lines;
  });
  const listRef = useRef<HTMLOListElement | null>(null);
  const [searching, setSearching] = useState<string | null>(null);
  // The open "Search again" box's answer was asked while the catalog loaded (reported with the answer).
  const [rowSearchFromLoading, setRowSearchFromLoading] = useState(false);
  const catalog = useCatalogStatus();
  const { prepare } = useCatalogSearchGateFor(catalog);
  const status = catalogNoticeStatus(catalog);
  const awaiting = lines.filter(awaitsLoadedCatalog);
  // The "Search again" box is open only on a live row that still shows it (not removed, not edited since). Remove and
  // edit close it in their handlers; this also covers rows the parent replaces, so the notice follows live rows only.
  const searchOpen =
    searching !== null &&
    lines.some(
      (item) =>
        item.key === searching && item.query !== undefined && item.text === item.resolvedText,
    );
  // One notice for the whole list and the open "Search again" box, by Add Food's rule: while the catalog loads, and
  // once it is ready until the rows and the box answered while it loaded have their new answers.
  const notice =
    !pageNoticeShown &&
    showCatalogLoadingNotice(status, awaiting.length > 0 || (searchOpen && rowSearchFromLoading));
  const rematchKeys = status === 'ready' ? awaiting.map((line) => line.key).join(' ') : '';

  const openSearch = (key: string | null): void => {
    setSearching(key);
    setRowSearchFromLoading(false);
  };
  // Removing or editing the row whose "Search again" box is open closes the box for good: only a tap on "Search
  // again" opens it, so an edited row that matches again does not reopen it by itself.
  const closeSearchOf = (key: string): void => {
    if (searching === key) openSearch(null);
  };

  // A re-match lands only on rows still waiting for it from the same text; edited, swapped and removed rows are left
  // alone. A failed re-match clears the mark, so the notice goes and the row keeps its "No match" and its actions.
  const landRematch = useEffectEvent(
    (asked: readonly ReviewLine[], answers: readonly ReviewLine[] | null): void => {
      const answerFor = new Map(
        asked.map((line, index) => [line.key, { asked: line, answer: answers?.[index] }]),
      );
      const stillWaiting = (item: ReviewLine): boolean => {
        const entry = answerFor.get(item.key);
        return (
          entry !== undefined &&
          awaitsLoadedCatalog(item) &&
          item.resolvedText === entry.asked.resolvedText
        );
      };
      if (!latest.current.some(stillWaiting)) return;
      onChange(
        latest.current.map((item) => {
          if (!stillWaiting(item)) return item;
          const answer = answerFor.get(item.key)?.answer;
          return answer ? { ...answer, key: item.key } : { ...item, matchedWhileLoading: false };
        }),
      );
    },
  );

  // The database became ready: rows that found nothing while it loaded are matched again, once, without a debounce.
  useEffect(() => {
    if (rematchKeys === '') return undefined;
    const keys = new Set(rematchKeys.split(' '));
    const asked = latest.current.filter((line) => keys.has(line.key));
    let live = true;
    resolveLines(asked.map(parsedFrom), { prepare }).then(
      (answers) => {
        if (live) landRematch(asked, answers);
      },
      () => {
        if (live) landRematch(asked, null);
      },
    );
    return () => {
      live = false;
    };
  }, [rematchKeys, prepare]);

  const swap = (key: string, hit: FoodHit): void => {
    const current = latest.current.find((item) => item.key === key);
    if (!current) return;
    const next = { ...withFood(current, hit.food), matchedWhileLoading: false };
    onChange(latest.current.map((item) => (item.key === key ? next : item)));
    openSearch(null);
    announcePolite(
      next.error ? `Line not added yet: ${next.error}` : `Matched ${next.snapshot?.name ?? ''}`,
    );
  };

  const rematch = async (key: string, text: string): Promise<void> => {
    const rowsLeft = FOOD_LINES_MAX - (latest.current.length - 1);
    const replacement = await reparse(text, rowsLeft, locale, {
      whileLoading: status === 'loading',
      prepare,
    });
    const [first, ...rest] = replacement;
    if (!first) return;
    const updated = latest.current.flatMap((item) =>
      item.key === key ? [{ ...first, key }, ...rest] : [item],
    );
    onChange(updated);
    const problems = replacement.filter((line) => line.error !== null);
    announcePolite(
      problems.length > 0
        ? `Line not added yet: ${problems.map((line) => line.error).join(' ')}`
        : `Matched ${replacement.map((line) => line.snapshot?.name ?? '').join(', ')}`,
    );
  };

  return (
    <>
      {/* Above the list it qualifies. When it goes while the reader is scrolled down the list, the rows stay put. */}
      <ScrollAnchor anchorRef={listRef}>{notice ? <CatalogLoadingNotice /> : null}</ScrollAnchor>
      <ol ref={listRef} className="flex flex-col gap-3" aria-label="Foods to review">
        {lines.map((line, index) => (
          <li key={line.key} className="flex items-start gap-2" data-testid="multi-add-line">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <TextField
                label={`Line ${String(index + 1)}`}
                value={line.text}
                onChange={(text) => {
                  closeSearchOf(line.key);
                  onChange(lines.map((item) => (item.key === line.key ? { ...item, text } : item)));
                }}
                onBlur={() => {
                  const current = latest.current.find((item) => item.key === line.key);
                  if (current && current.text !== current.resolvedText)
                    void rematch(line.key, current.text);
                }}
                isInvalid={line.error !== null}
                {...(line.error ? { errorMessage: line.error } : {})}
                {...(estimateChip ? { 'aria-labelledby': `${chipId}-${line.key}` } : {})}
              />
              {estimateChip ? (
                <span
                  data-estimate-chip
                  className="inline-flex w-fit shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-line-subtle px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-fg-muted"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                  <span aria-hidden="true">{estimateChip}</span>
                  {/* `hidden`: aria-labelledby still reads it, and browse mode doesn't meet a stray ", AI estimate". */}
                  <span id={`${chipId}-${line.key}`} hidden>
                    {`, ${estimateChip}`}
                  </span>
                </span>
              ) : null}
              {line.snapshot ? (
                <p className="text-[length:var(--text-sm)] text-fg-muted">
                  <span className="font-medium text-fg">{line.snapshot.name}</span>
                  {' · '}
                  {foodDetail(line.snapshot, energyUnit, numbersLight)}
                </p>
              ) : null}
              {line.query !== undefined && line.text === line.resolvedText ? (
                searching === line.key ? (
                  <RowSearch
                    row={index + 1}
                    initialQuery={line.query}
                    energyUnit={energyUnit}
                    numbersLight={numbersLight}
                    onPick={(hit) => {
                      swap(line.key, hit);
                    }}
                    onCancel={() => {
                      openSearch(null);
                    }}
                    onAnswerFromLoading={setRowSearchFromLoading}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Search again for line ${String(index + 1)}`}
                      onPress={() => {
                        openSearch(line.key);
                      }}
                    >
                      Search again
                    </Button>
                    {line.snapshot === null ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Create food for line ${String(index + 1)}`}
                        onPress={() => {
                          void navigate({
                            href: `/food/library/foods/new?name=${encodeURIComponent(line.query ?? '')}`,
                          });
                        }}
                      >
                        {LIBRARY_COPY.createFood}
                      </Button>
                    ) : null}
                  </div>
                )
              ) : null}
            </div>
            <IconButton
              aria-label={`Remove line ${String(index + 1)}`}
              onPress={() => {
                closeSearchOf(line.key);
                onChange(lines.filter((item) => item.key !== line.key));
              }}
              className="mt-6"
            >
              <X aria-hidden="true" className="size-5" />
            </IconButton>
          </li>
        ))}
      </ol>
    </>
  );
}

export interface MultiAddProps {
  readonly sections: readonly DiarySection[];
  readonly sectionId: string | null;
  readonly onSectionChange?: (sectionId: string | null) => void;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  /** Logs the valid lines; resolve true when saved. */
  readonly onSubmit: (
    snapshots: readonly NutritionSnapshot[],
    sectionId: string | null,
  ) => Promise<boolean>;
  readonly onCancel: () => void;
  /** Focuses the text box on mount (opened with router state `{ quickMode: 'multi' }`). */
  readonly autoFocus?: boolean;
  /** BCP 47 locale for decimal commas; the runtime default when omitted. */
  readonly locale?: string;
  /** Add Food's own loading banner is showing: see {@link MultiAddReviewProps.pageNoticeShown}. */
  readonly pageNoticeShown?: boolean;
}

export function MultiAdd({
  sections,
  sectionId,
  onSectionChange,
  energyUnit,
  numbersLight,
  onSubmit,
  onCancel,
  autoFocus = false,
  locale,
  pageNoticeShown = false,
}: MultiAddProps) {
  const catalog = useCatalogStatus();
  const { prepare } = useCatalogSearchGateFor(catalog);
  const catalogLoading = catalogNoticeStatus(catalog) === 'loading';
  const [text, setText] = useState('');
  const [listError, setListError] = useState<string | null>(null);
  const [lines, setLines] = useState<ReviewLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<string | null>(sectionId ?? sections[0]?.id ?? null);
  const [prevSectionId, setPrevSectionId] = useState<string | null>(sectionId);
  if (sectionId !== prevSectionId) {
    setPrevSectionId(sectionId);
    setSection(sectionId ?? sections[0]?.id ?? null);
  }
  const valid = (lines ?? []).filter(
    (line) => line.snapshot !== null && line.error === null && line.text === line.resolvedText,
  );

  const review = async (): Promise<void> => {
    const parsed = parseMultiAdd(text, locale);
    if (!parsed.ok) {
      setListError(MULTI_ADD_TEXT[parsed.error]);
      return;
    }
    if (parsed.lines.length === 0) {
      setListError(MULTI_ADD_TEXT.missingFood);
      return;
    }
    setListError(null);
    setBusy(true);
    try {
      const resolved = await resolveLines(parsed.lines, { whileLoading: catalogLoading, prepare });
      setLines(resolved);
      const problems = resolved.filter((line) => line.error !== null).length;
      announcePolite(reviewReadyAnnouncement(resolved.length - problems, resolved.length));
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
          autoFocus={autoFocus}
          value={text}
          onChange={setText}
          isInvalid={listError !== null}
          {...(listError ? { errorMessage: listError } : {})}
        />
        <div
          data-multi-add-footer=""
          className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] z-[var(--z-sticky)] -mx-4 flex flex-wrap justify-end gap-2 border-t border-line-subtle bg-surface px-4 py-3 lg:bottom-0 lg:-mx-6 lg:px-6"
        >
          <Button variant="ghost" onPress={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isDisabled={busy || text.trim() === ''}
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
        pageNoticeShown={pageNoticeShown}
        {...(locale ? { locale } : {})}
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
          onSelectionChange={(next) => {
            setSection(next);
            onSectionChange?.(next);
          }}
        />
      ) : null}
      <div
        data-multi-add-footer=""
        className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] z-[var(--z-sticky)] -mx-4 flex flex-wrap justify-end gap-2 border-t border-line-subtle bg-surface px-4 py-3 lg:bottom-0 lg:-mx-6 lg:px-6"
      >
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
          isDisabled={busy || valid.length === 0}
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
