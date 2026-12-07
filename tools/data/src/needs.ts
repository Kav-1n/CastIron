/**
 * Apparatus inference rules, `needs.csv` curation overrides, and instruction keyword audit for
 * catalog exercises (PRD PG-8, ON-3, TR-8; B2b Deliverables 2–4).
 *
 * Pure and deterministic: no `Date`, randomness, I/O or input mutation.
 *
 * Note: `NEEDS_RULES`, `AUDIT_KEYWORDS`, and `NOT_A_RACK` are heuristics over upstream exercise
 * names and instruction text (`yuhonas/free-exercise-db` has no `bench` or `rack` equipment value,
 * so a barbell bench press is tagged only `barbell` upstream). `tools/data/curation/needs.csv`
 * overrides or confirms rule results after manual review of exercise instructions.
 */
import {
  APPARATUS,
  type Apparatus,
  type CatalogExercise,
  type Equipment,
  type MovementPattern,
} from '@castiron/core/schema';

export type NeedsRuleId =
  | 'B1'
  | 'B2'
  | 'B3'
  | 'B4'
  | 'B5'
  | 'B6'
  | 'K1'
  | 'K2'
  | 'K3'
  | 'K4'
  | 'K5'
  | 'P1'
  | 'P2'
  | 'D1'
  | 'D2';

/** Structural exercise fields read by `inferNeeds` and `NEEDS_RULES`. */
export interface NeedsRuleInput {
  readonly id: string;
  readonly name: string;
  readonly equipment: Equipment;
  readonly movementPattern: MovementPattern;
}

/** One heuristic apparatus rule in {@link NEEDS_RULES}. */
export interface NeedsRule {
  readonly id: NeedsRuleId;
  readonly apparatus: Apparatus;
  readonly reason: string;
  readonly test: (exercise: NeedsRuleInput, precomputedMatchText?: string) => boolean;
}

/** Parsed row from `tools/data/curation/needs.csv`. */
export interface NeedsOverride {
  readonly id: string;
  readonly csvId: string;
  readonly needs: readonly Apparatus[];
  readonly reason: string;
}

/** Unresolved keyword hit surfaced by the instruction audit when no `needs.csv` row covers it. */
export interface UnresolvedInstructionHit {
  readonly id: string;
  readonly apparatus: Apparatus;
  readonly keyword: string;
}

/**
 * Summary produced by applying `NEEDS_RULES`, `needs.csv` overrides, and the instruction audit.
 *
 * `unresolvedInstructionHits` / `unresolvedHits` record keyword hits in the curated
 * `CatalogExercise.instructions` (matching B2b's 84 pre-triage hits on 81 exercises), while
 * `unresolvedUpstreamInstructionHits` / `unresolvedUpstreamHits` record keyword hits in the raw
 * upstream `free-exercise-db` instructions (94 pre-triage hits on 91 exercises) so a curated
 * instruction rewrite in `curation/exercises.csv` cannot hide an upstream apparatus mention.
 */
export interface NeedsAuditSummary {
  readonly ruleHits: Record<NeedsRuleId, number>;
  readonly unresolvedInstructionHits: Record<Apparatus, number>;
  readonly unresolvedUpstreamInstructionHits: Record<Apparatus, number>;
  readonly unresolvedHits: readonly UnresolvedInstructionHit[];
  readonly unresolvedUpstreamHits: readonly UnresolvedInstructionHit[];
  readonly changed: readonly string[];
  readonly confirmed: readonly string[];
}

const APPARATUS_SET: ReadonlySet<string> = new Set<string>(APPARATUS);

const FREE_EQUIPMENT: ReadonlySet<Equipment> = new Set<Equipment>([
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
]);

const B2_EQUIPMENT: ReadonlySet<Equipment> = new Set<Equipment>([
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'cable',
  'smith',
  'band',
]);

const B3_EQUIPMENT: ReadonlySet<Equipment> = new Set<Equipment>([
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'smith',
]);

const P1_EQUIPMENT: ReadonlySet<Equipment> = new Set<Equipment>(['bodyweight', 'other', 'band']);

const P1_PATTERNS: ReadonlySet<MovementPattern> = new Set<MovementPattern>([
  'verticalPull',
  'horizontalPull',
  'isolationUpper',
  'core',
]);

const BODYWEIGHT_OR_OTHER: ReadonlySet<Equipment> = new Set<Equipment>(['bodyweight', 'other']);

/**
 * Builds the lowercase match string tested by {@link NEEDS_RULES}:
 * `<lowercase display name> | <lowercase upstream id with "_" as space>`, or nothing after `" | "`
 * for Castiron additions (`fx:cs-…`). Keeping the upstream id preserves words a curated display
 * name may omit.
 */
export function needsMatchText(exercise: Pick<NeedsRuleInput, 'id' | 'name'>): string {
  const rawId = exercise.id.startsWith('fx:') ? exercise.id.slice(3) : exercise.id;
  const idWords = rawId.startsWith('cs-') ? '' : rawId.toLowerCase().replaceAll('_', ' ');
  return `${exercise.name.toLowerCase()} | ${idWords}`;
}

/** Canonicalizes an apparatus collection into deduplicated `APPARATUS` enum order. */
export function canonicalNeeds(items: Iterable<Apparatus>): Apparatus[] {
  const set = new Set<Apparatus>(items);
  return APPARATUS.filter((app) => set.has(app));
}

/**
 * Heuristic table mapping exercise names, equipment, and movement patterns to fixed apparatus
 * (`rack`, `bench`, `pullUpBar`, `dipBars`). Upstream `free-exercise-db` has no bench or rack
 * equipment value (e.g. barbell bench press is just `barbell`); `curation/needs.csv` overrides or
 * confirms these heuristic results where names alone under- or over-predict setup kit.
 */
export const NEEDS_RULES: readonly NeedsRule[] = Object.freeze([
  {
    id: 'B1',
    apparatus: 'bench',
    reason: 'Non-machine, non-conditioning/mobility exercise naming a bench',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.equipment !== 'machine' &&
        ex.movementPattern !== 'conditioning' &&
        ex.movementPattern !== 'mobility' &&
        /\bbench\b/.test(t)
      );
    },
  },
  {
    id: 'B2',
    apparatus: 'bench',
    reason: 'Incline or decline free-weight, cable, Smith, or band exercise (excluding push-ups)',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        B2_EQUIPMENT.has(ex.equipment) &&
        /\b(incline|decline)\b/.test(t) &&
        !/\b(push[- ]?ups?|pushups?)\b/.test(t)
      );
    },
  },
  {
    id: 'B3',
    apparatus: 'bench',
    reason: 'Free-weight or Smith horizontal push not done standing, on the floor, or as push-ups',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.movementPattern === 'horizontalPush' &&
        B3_EQUIPMENT.has(ex.equipment) &&
        !/\b(floor|standing|push[- ]?ups?|pushups?|squeeze|svend)\b/.test(t)
      );
    },
  },
  {
    id: 'B4',
    apparatus: 'bench',
    reason: 'Seated, lying, prone, or supine free-weight exercise not on the floor or a ball',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        FREE_EQUIPMENT.has(ex.equipment) &&
        /\b(seated|lying|prone|supine)\b/.test(t) &&
        !/\b(floor|ball|on the ground)\b/.test(t)
      );
    },
  },
  {
    id: 'B5',
    apparatus: 'bench',
    reason: 'Non-machine hip thrust, Bulgarian/RFESS, preacher, spider curl, or pullover',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.equipment !== 'machine' &&
        /\b(hip thrusts?|bulgarian|rear[- ]foot[- ]elevated|preacher|spider curls?|pullovers?)\b/.test(
          t,
        )
      );
    },
  },
  {
    id: 'B6',
    apparatus: 'bench',
    reason: 'Decline core exercise (decline sit-ups and crunches)',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return ex.movementPattern === 'core' && /\bdecline\b/.test(t);
    },
  },
  {
    id: 'K1',
    apparatus: 'rack',
    reason: 'Barbell squat or lunge not pulled or supported from the floor',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.equipment === 'barbell' &&
        (ex.movementPattern === 'squat' || ex.movementPattern === 'lunge') &&
        !/\b(hack|jefferson|sissy|thruster|from the floor)\b/.test(t)
      );
    },
  },
  {
    id: 'K2',
    apparatus: 'rack',
    reason: 'Barbell horizontal push or bench/floor/board press (excluding pullovers)',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.equipment === 'barbell' &&
        (ex.movementPattern === 'horizontalPush' ||
          /\b(bench press|floor press|board press)\b/.test(t)) &&
        !/\bpullovers?\b/.test(t)
      );
    },
  },
  {
    id: 'K3',
    apparatus: 'rack',
    reason: 'Barbell overhead, military, behind-the-neck, Bradford, push press, or jerk',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.equipment === 'barbell' &&
        ex.movementPattern === 'verticalPush' &&
        /\b(military|overhead press|shoulder press|press behind|behind the neck|behind neck|push press|bradford|jerk)\b/.test(
          t,
        )
      );
    },
  },
  {
    id: 'K4',
    apparatus: 'rack',
    reason: 'Barbell good morning, rack pull, pin press, or standing barbell calf raise',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        ex.equipment === 'barbell' &&
        /\b(good morning|rack pulls?|pin presse?s?|off pins|standing barbell calf|standing calf|rocking standing calf)\b/.test(
          t,
        )
      );
    },
  },
  {
    id: 'K5',
    apparatus: 'rack',
    reason: 'Bodyweight inverted row on a bar set low in a rack',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return ex.equipment === 'bodyweight' && /\binverted rows?\b/.test(t);
    },
  },
  {
    id: 'P1',
    apparatus: 'pullUpBar',
    reason: 'Bodyweight, band, or other-equipment pull-up, chin-up, or muscle-up',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        P1_EQUIPMENT.has(ex.equipment) &&
        P1_PATTERNS.has(ex.movementPattern) &&
        /\b(pull[- ]?ups?|pullups?|chin[- ]?ups?|chins?|muscle[- ]?ups?)\b/.test(t) &&
        !/\b(machine|chin to chest)\b/.test(t)
      );
    },
  },
  {
    id: 'P2',
    apparatus: 'pullUpBar',
    reason: 'Bodyweight or other-equipment hanging exercise',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return BODYWEIGHT_OR_OTHER.has(ex.equipment) && /\bhanging\b/.test(t);
    },
  },
  {
    id: 'D1',
    apparatus: 'dipBars',
    reason: 'Bodyweight or other-equipment dip not on a bench, machine, or rings',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return (
        BODYWEIGHT_OR_OTHER.has(ex.equipment) &&
        /\bdips?\b/.test(t) &&
        !/\b(bench|machine|ring|rings|jerk|squat)\b/.test(t)
      );
    },
  },
  {
    id: 'D2',
    apparatus: 'dipBars',
    reason: 'Exercise naming parallel bars',
    test: (ex, text) => {
      const t = text ?? needsMatchText(ex);
      return /\bparallel bars?\b/.test(t);
    },
  },
]);

/**
 * Pure heuristic inference of fixed apparatus (`needs`) from an exercise's name, id, equipment,
 * and movement pattern, returned in canonical `APPARATUS` order.
 */
export function inferNeeds(exercise: NeedsRuleInput): Apparatus[] {
  const text = needsMatchText(exercise);
  const matched = new Set<Apparatus>();
  for (const rule of NEEDS_RULES) {
    if (rule.test(exercise, text)) {
      matched.add(rule.apparatus);
    }
  }
  return APPARATUS.filter((app) => matched.has(app));
}

/**
 * Heuristic list of whole-word instruction phrases where "rack" refers to a body position, verb,
 * storage rack, or built-in machine catch rather than a squat/power rack apparatus. Stripped before
 * testing `AUDIT_KEYWORDS.rack`.
 */
export const NOT_A_RACK = Object.freeze([
  'rack position',
  'racked position',
  'front rack',
  'racking',
  'racked',
  'machine rack',
  'rack of the machine',
  'calf rack',
  'dumbbell rack',
  'weight rack',
  'from the rack of dumbbells',
] as const);

const NOT_A_RACK_SORTED = [...NOT_A_RACK].sort((a, b) => b.length - a.length);
const NOT_A_RACK_RE = new RegExp(
  `\\b(?:${NOT_A_RACK_SORTED.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'g',
);

/** Deletes whole-word {@link NOT_A_RACK} phrases from lowercased instruction text. */
export function stripNotARackPhrases(lowercasedInstructions: string): string {
  return lowercasedInstructions.replace(NOT_A_RACK_RE, ' ');
}

/**
 * Heuristic keyword regexes per apparatus used by the build-time instruction audit to surface
 * setups mentioned only in exercise instructions (e.g. "Set the bar up in a power rack") so every
 * hit is explicitly reviewed in `curation/needs.csv`.
 */
export const AUDIT_KEYWORDS: Readonly<Record<Apparatus, RegExp>> = Object.freeze({
  rack: /\b(squat rack|power rack|rack|squat stands?|uprights|j-hooks|safet(y|ies) (pins|bars))\b/,
  bench: /\bbench\b/,
  pullUpBar: /\b(pull-?up bar|chin-?up bar|chinning bar|overhead bar|hang from|hanging from)\b/,
  dipBars: /\b(dip bars?|dipping bars?|parallel bars?|dip station|dip handles?)\b/,
});

/**
 * Parses `tools/data/curation/needs.csv` (`id,needs,reason`, bare upstream/addition ids without the
 * `fx:` prefix) into a `Map` keyed by full catalog id (`fx:<id>`). Fails loudly naming the 1-based
 * row number on bad headers, `fx:`-prefixed ids, commas in `reason`, empty/unknown/duplicate ids,
 * unknown/repeated apparatus values, or empty reasons.
 */
export function parseNeedsCsv(
  csvText: string,
  validExerciseIds: ReadonlySet<string>,
): Map<string, NeedsOverride> {
  const normalizedText = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const rawLines = normalizedText.split(/\r?\n/);
  const overrides = new Map<string, NeedsOverride>();

  let headerChecked = false;
  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNumber = idx + 1;
    const line = rawLines[idx] ?? '';
    if (!headerChecked) {
      if (line.trim() === '') continue;
      const headerCols = line.split(',').map((c) => c.trim());
      if (
        headerCols.length !== 3 ||
        headerCols[0] !== 'id' ||
        headerCols[1] !== 'needs' ||
        headerCols[2] !== 'reason'
      ) {
        throw new Error(
          `Invalid header in curation/needs.csv at row ${lineNumber}: expected "id,needs,reason", got "${line}"`,
        );
      }
      headerChecked = true;
      continue;
    }

    if (line.trim() === '') continue;

    const cols = line.split(',');
    const rawIdCell = (cols[0] ?? '').trim();
    const label = rawIdCell !== '' ? `row ${lineNumber} ("${rawIdCell}")` : `row ${lineNumber}`;

    if (cols.length < 3) {
      throw new Error(
        `Invalid curation/needs.csv ${label}: expected 3 columns (id,needs,reason), got ${cols.length}`,
      );
    }
    if (cols.length > 3) {
      throw new Error(`Invalid curation/needs.csv ${label}: reason must not contain commas`);
    }

    if (rawIdCell === '') {
      throw new Error(`Invalid curation/needs.csv row ${lineNumber}: empty exercise id`);
    }

    if (rawIdCell.startsWith('fx:')) {
      throw new Error(
        `Invalid curation/needs.csv ${label}: id must not carry the "fx:" prefix (use bare id "${rawIdCell.slice(3)}")`,
      );
    }

    const csvId = rawIdCell;
    const fullId = `fx:${csvId}`;

    if (!validExerciseIds.has(fullId)) {
      throw new Error(`Invalid curation/needs.csv ${label}: unknown exercise id "${fullId}"`);
    }
    if (overrides.has(fullId)) {
      throw new Error(`Invalid curation/needs.csv ${label}: duplicate exercise id "${fullId}"`);
    }

    const rawNeedsCell = (cols[1] ?? '').trim();
    const parsedSet = new Set<Apparatus>();
    if (rawNeedsCell !== '') {
      const parts = rawNeedsCell.split('|');
      for (const part of parts) {
        const trimmed = part.trim();
        if (!APPARATUS_SET.has(trimmed)) {
          throw new Error(
            `Invalid curation/needs.csv ${label}: unknown apparatus "${trimmed}" in "${rawNeedsCell}"`,
          );
        }
        const app = trimmed as Apparatus;
        if (parsedSet.has(app)) {
          throw new Error(
            `Invalid curation/needs.csv ${label}: repeated apparatus "${app}" in "${rawNeedsCell}"`,
          );
        }
        parsedSet.add(app);
      }
    }

    const reason = (cols[2] ?? '').trim();
    if (reason === '') {
      throw new Error(`Invalid curation/needs.csv ${label}: empty reason`);
    }

    overrides.set(fullId, {
      id: fullId,
      csvId,
      needs: APPARATUS.filter((app) => parsedSet.has(app)),
      reason,
    });
  }

  if (!headerChecked) {
    throw new Error('Empty curation/needs.csv: expected header "id,needs,reason"');
  }

  return overrides;
}

function sameNeeds(a: readonly Apparatus[], b: readonly Apparatus[]): boolean {
  return a.length === b.length && a.every((val, i) => val === b[i]);
}

function findUnmatchedInstructionKeywords(
  instructions: readonly string[],
  finalNeeds: readonly Apparatus[],
): UnresolvedInstructionHit[] {
  const hits: UnresolvedInstructionHit[] = [];
  const joined = instructions.join(' ').toLowerCase();
  for (const app of APPARATUS) {
    if (finalNeeds.includes(app)) continue;
    const targetText = app === 'rack' ? stripNotARackPhrases(joined) : joined;
    const m = AUDIT_KEYWORDS[app].exec(targetText);
    if (m !== null) {
      hits.push({
        id: '',
        apparatus: app,
        keyword: m[0],
      });
    }
  }
  return hits;
}

/**
 * Purely applies `NEEDS_RULES` and `needs.csv` overrides to `exercises` (returning new exercise
 * objects without mutating inputs) and audits both curated `CatalogExercise.instructions` and raw
 * upstream `free-exercise-db` instructions (when supplied via `upstreamInstructionsById`) on every
 * non-`mobility` exercise without a `needs.csv` row.
 *
 * Auditing both text sources keeps `unresolvedInstructionHits` aligned with the curated catalog
 * text (B2b's 84 pre-triage hits on 81 exercises) while reporting upstream hits separately under
 * `unresolvedUpstreamInstructionHits` (94 pre-triage hits on 91 exercises) so a curated instruction
 * rewrite in `curation/exercises.csv` cannot mask an upstream apparatus mention from the build guard.
 */
export function applyNeedsAndAudit(
  exercises: readonly CatalogExercise[],
  overrides: ReadonlyMap<string, NeedsOverride> = new Map(),
  upstreamInstructionsById?: ReadonlyMap<string, readonly string[]>,
): {
  readonly exercises: CatalogExercise[];
  readonly audit: NeedsAuditSummary;
} {
  const ruleHits: Record<NeedsRuleId, number> = {
    B1: 0,
    B2: 0,
    B3: 0,
    B4: 0,
    B5: 0,
    B6: 0,
    K1: 0,
    K2: 0,
    K3: 0,
    K4: 0,
    K5: 0,
    P1: 0,
    P2: 0,
    D1: 0,
    D2: 0,
  };
  const unresolvedInstructionHits: Record<Apparatus, number> = {
    rack: 0,
    bench: 0,
    pullUpBar: 0,
    dipBars: 0,
  };
  const unresolvedUpstreamInstructionHits: Record<Apparatus, number> = {
    rack: 0,
    bench: 0,
    pullUpBar: 0,
    dipBars: 0,
  };
  const unresolvedHits: UnresolvedInstructionHit[] = [];
  const unresolvedUpstreamHits: UnresolvedInstructionHit[] = [];
  const changed: string[] = [];
  const confirmed: string[] = [];

  const updatedExercises: CatalogExercise[] = exercises.map((ex) => {
    const text = needsMatchText(ex);
    const matched = new Set<Apparatus>();
    for (const rule of NEEDS_RULES) {
      if (rule.test(ex, text)) {
        ruleHits[rule.id]++;
        matched.add(rule.apparatus);
      }
    }
    const inferred = APPARATUS.filter((app) => matched.has(app));

    const override = overrides.get(ex.id);
    const finalNeeds = override !== undefined ? [...override.needs] : inferred;

    if (override !== undefined) {
      if (sameNeeds(finalNeeds, inferred)) {
        confirmed.push(override.csvId);
      } else {
        changed.push(override.csvId);
      }
    } else if (ex.movementPattern !== 'mobility') {
      for (const hit of findUnmatchedInstructionKeywords(ex.instructions, finalNeeds)) {
        unresolvedInstructionHits[hit.apparatus]++;
        unresolvedHits.push({
          id: ex.id,
          apparatus: hit.apparatus,
          keyword: hit.keyword,
        });
      }

      const rawInstructions = upstreamInstructionsById?.get(ex.id) ?? ex.instructions;
      for (const hit of findUnmatchedInstructionKeywords(rawInstructions, finalNeeds)) {
        unresolvedUpstreamInstructionHits[hit.apparatus]++;
        unresolvedUpstreamHits.push({
          id: ex.id,
          apparatus: hit.apparatus,
          keyword: hit.keyword,
        });
      }
    }

    return {
      ...ex,
      needs: finalNeeds,
    };
  });

  changed.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  confirmed.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    exercises: updatedExercises,
    audit: {
      ruleHits,
      unresolvedInstructionHits,
      unresolvedUpstreamInstructionHits,
      unresolvedHits,
      unresolvedUpstreamHits,
      changed,
      confirmed,
    },
  };
}

/**
 * Throws an Error listing every unresolved instruction audit hit across both curated and upstream
 * instructions if any exist, so a curated rewrite cannot hide an upstream apparatus mention.
 */
export function assertNoUnresolvedInstructionHits(audit: NeedsAuditSummary): void {
  if (audit.unresolvedHits.length === 0 && audit.unresolvedUpstreamHits.length === 0) return;
  const curatedKeys = new Set(audit.unresolvedHits.map((h) => `${h.id}\0${h.apparatus}`));
  const details = [
    ...audit.unresolvedHits.map((h) => `${h.id} (${h.apparatus}: "${h.keyword}")`),
    ...audit.unresolvedUpstreamHits
      .filter((h) => !curatedKeys.has(`${h.id}\0${h.apparatus}`))
      .map((h) => `${h.id} (upstream ${h.apparatus}: "${h.keyword}")`),
  ];
  throw new Error(
    `Unresolved exercise instruction apparatus hits (${details.length}; triage in curation/needs.csv): ${details.join(', ')}`,
  );
}
