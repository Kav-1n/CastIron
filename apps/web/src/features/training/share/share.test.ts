/**
 * Unit tests for Workout Share Card data builder, truncation, canvas rendering, privacy/WB-2
 * invariants, and Web Share / download fallback delivery (PRD TR-11, WB-1, WB-2; B6b-2 §4).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExerciseId, TableRecord } from '@castiron/core/schema';
import { catalogRowToExercise, type ExerciseRecord } from '../data';
import { makeCatalogExercise, makeSetInput, makeUuid, makeWorkoutInput } from '../test/fixtures';
import { deliverShareCardPng, shareCardFileName } from './deliverShareCard';
import {
  drawShareCardToContext,
  readShareCardPalette,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_TITLE_FONT,
  SHARE_CARD_WIDTH,
} from './renderShareCard';
import { buildShareCardData, SHARE_CARD_MAX_EXERCISES, truncateTextByWidth } from './shareCardData';

function stampLike<T extends Record<string, unknown>>(
  base: T,
): T & {
  readonly v: number;
  readonly hlc: string;
  readonly updatedAt: number;
  readonly deleted: boolean;
} {
  return {
    ...base,
    v: 1,
    hlc: '0000000000000-0000-a',
    updatedAt: 1_700_000_000_000,
    deleted: false,
  };
}

function makeFakeCanvasContext(): {
  readonly ctx: CanvasRenderingContext2D;
  readonly texts: string[];
  readonly fonts: string[];
} {
  const texts: string[] = [];
  const fonts: string[] = [];
  let currentFont = '';
  const ctx = {
    get font() {
      return currentFont;
    },
    set font(val: string) {
      currentFont = val;
      fonts.push(val);
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'top',
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    measureText: (str: string) => ({ width: str.length * 16 }),
    fillText: (str: string) => {
      texts.push(str);
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, texts, fonts };
}

describe('[TR-11] [WB-2] Workout share card data, privacy invariants, canvas & delivery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds up to 8 exercises in user units and NEVER leaks notes, bodyweight, kcal or readiness', () => {
    const bench = catalogRowToExercise(
      makeCatalogExercise('fx:Barbell_Bench_Press_-_Medium_Grip', {
        name: 'Barbell Bench Press',
        loadType: 'barbell',
      }),
    );
    const pullup = catalogRowToExercise(
      makeCatalogExercise('fx:Pullups', {
        name: 'Pull-Up',
        equipment: 'bodyweight',
        loadType: 'bodyweight',
        bodyweightFraction: 1,
      }),
    );
    const dip = catalogRowToExercise(
      makeCatalogExercise('fx:Dips_-_Chest_Version', {
        name: 'Chest Dip',
        equipment: 'bodyweight',
        loadType: 'bodyweight',
        bodyweightFraction: 1,
      }),
    );
    const pushup = catalogRowToExercise(
      makeCatalogExercise('fx:Pushups', {
        name: 'Push-Up',
        equipment: 'bodyweight',
        loadType: 'bodyweight',
        bodyweightFraction: 0.65,
      }),
    );

    const exercisesById = new Map<ExerciseId, ExerciseRecord>([
      [bench.id, bench],
      [pullup.id, pullup],
      [dip.id, dip],
      [pushup.id, pushup],
    ]);

    // Create 9 slots to verify the 8-exercise cap + extraExerciseCount === 1.
    const extraExercises: ExerciseRecord[] = [];
    for (let i = 0; i < 5; i += 1) {
      const ex = catalogRowToExercise(
        makeCatalogExercise(`fx:Extra_Lift_${String(i + 1)}`, {
          name: `Extra Lift ${String(i + 1)}`,
          loadType: 'barbell',
        }),
      );
      extraExercises.push(ex);
      exercisesById.set(ex.id, ex);
    }

    const allSlots = [bench, pullup, dip, pushup, ...extraExercises].map((ex, idx) => ({
      key: makeUuid(800 + idx),
      exerciseId: ex.id,
      supersetGroup: null,
      restSec: null,
      notes: `PRIVATE_SLOT_NOTE_${String(idx)}`,
      target: { sets: [], suggestion: null },
    }));

    const workout = stampLike(
      makeWorkoutInput({
        id: makeUuid(899),
        day: '2026-12-08',
        startedAt: Date.parse('2026-12-08T10:00:00Z'),
        endedAt: Date.parse('2026-12-08T10:48:00Z'),
        status: 'completed',
        name: 'Upper Power',
        notes: 'SECRET_WORKOUT_NOTE 450 kcal burned',
        readiness: 2,
        bodyweight: { value: 84.7, unit: 'kg' },
        exercises: allSlots,
      }),
    ) as unknown as TableRecord<'workouts'>;

    const [slot0, slot1, slot2, slot3] = allSlots;
    if (!slot0 || !slot1 || !slot2 || !slot3) throw new Error('Expected slots');
    const sets: TableRecord<'sets'>[] = [
      // Bench: 1 warmup + 2 working sets (best: 100 kg x 5)
      stampLike(
        makeSetInput(workout.id, slot0.key, bench.id, {
          kind: 'warmup',
          weight: { value: 60, unit: 'kg' },
          reps: 8,
          note: 'SECRET_SET_NOTE',
        }),
      ),
      stampLike(
        makeSetInput(workout.id, slot0.key, bench.id, {
          order: 1000,
          weight: { value: 95, unit: 'kg' },
          reps: 5,
          note: 'SECRET_SET_NOTE',
        }),
      ),
      stampLike(
        makeSetInput(workout.id, slot0.key, bench.id, {
          order: 2000,
          weight: { value: 100, unit: 'kg' },
          reps: 5,
        }),
      ),
      // Pull-Up: weighted bodyweight (+10 kg x 8) -> shows BW +10 kg × 8 (never 84.7 kg!)
      stampLike(
        makeSetInput(workout.id, slot1.key, pullup.id, {
          order: 1000,
          weight: { value: 10, unit: 'kg' },
          reps: 8,
        }),
      ),
      // Dip: assisted bodyweight (-15 kg x 10) -> shows BW −15 kg × 10 (never 84.7 kg!)
      stampLike(
        makeSetInput(workout.id, slot2.key, dip.id, {
          order: 1000,
          weight: { value: -15, unit: 'kg' },
          reps: 10,
        }),
      ),
      // Push-Up: pure bodyweight (null x 20) -> shows BW × 20 (never 84.7 kg!)
      stampLike(
        makeSetInput(workout.id, slot3.key, pushup.id, { order: 1000, weight: null, reps: 20 }),
      ),
      // 5 extra barbell lifts
      ...allSlots.slice(4).map((slot, idx) =>
        stampLike(
          makeSetInput(workout.id, slot.key, slot.exerciseId, {
            id: makeUuid(850 + idx),
            weight: { value: 50, unit: 'kg' },
            reps: 10,
          }),
        ),
      ),
    ] as unknown as TableRecord<'sets'>[];

    const dataKg = buildShareCardData({
      workout,
      sets,
      exercisesById,
      prCount: 2,
      massUnit: 'kg',
      locale: 'en-US',
    });

    expect(dataKg.workoutName).toBe('Upper Power');
    expect(dataKg.durationText).toBe('48 min');
    expect(dataKg.workingSetCount).toBe(10); // excludes warmup
    expect(dataKg.prCount).toBe(2);
    expect(dataKg.exercises).toHaveLength(SHARE_CARD_MAX_EXERCISES);
    expect(dataKg.extraExerciseCount).toBe(1);
    expect(dataKg.exercises[0]).toEqual({
      name: 'Barbell Bench Press',
      setCountText: '2 sets',
      bestSetText: '100 kg × 5',
    });
    expect(dataKg.exercises[1]?.bestSetText).toBe('BW +10 kg × 8');
    expect(dataKg.exercises[2]?.bestSetText).toBe('BW −15 kg × 10');
    expect(dataKg.exercises[3]?.bestSetText).toBe('BW × 20');

    // Verify user unit conversion to lb as well.
    const dataLb = buildShareCardData({
      workout,
      sets,
      exercisesById,
      prCount: 2,
      massUnit: 'lb',
      locale: 'en-US',
    });
    expect(dataLb.exercises[0]?.bestSetText).toContain('lb × 5');

    // Render onto fake 2D canvas and verify privacy invariants + exact font + emoji-free PRs label.
    const { ctx, texts, fonts } = makeFakeCanvasContext();
    const palette = readShareCardPalette();
    const drawn = drawShareCardToContext(ctx, dataKg, palette);
    const joined = [...drawn, ...texts].join('\n');

    expect(SHARE_CARD_WIDTH).toBe(1080);
    expect(SHARE_CARD_HEIGHT).toBe(1350);
    expect(fonts).toContain(SHARE_CARD_TITLE_FONT);
    expect(joined).toContain('PRs');
    expect(joined).toContain('+1 more exercise');

    // Privacy & WB-2 checks: NEVER contains notes, body weight, kcal, readiness, or emoji!
    expect(joined).not.toContain('SECRET_WORKOUT_NOTE');
    expect(joined).not.toContain('PRIVATE_SLOT_NOTE');
    expect(joined).not.toContain('SECRET_SET_NOTE');
    expect(joined).not.toContain('84.7');
    expect(joined).not.toContain('84.7 kg');
    expect(joined).not.toContain('kcal');
    expect(joined).not.toContain('kJ');
    expect(joined).not.toContain('Readiness');
    expect(joined).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it('truncates 200-character names cleanly with an ellipsis', () => {
    const longName = 'A'.repeat(200);
    const truncated = truncateTextByWidth(longName, 160, (s) => s.length * 16);
    expect(truncated.endsWith('…')).toBe(true);
    expect(truncated.length * 16).toBeLessThanOrEqual(160);
  });

  it('contains zero hard-coded hex or rgb colour literals in features/training/share/', () => {
    const files = [
      'copy.ts',
      'shareCardData.ts',
      'renderShareCard.ts',
      'deliverShareCard.ts',
      'ShareSummaryButton.tsx',
    ];
    for (const file of files) {
      const src = readFileSync(
        resolve(process.cwd(), 'apps/web/src/features/training/share', file),
        'utf8',
      );
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src).not.toMatch(/\brgba?\s*\(/i);
    }
  });

  it('shares via navigator.share when canShare({ files }) is true, handles AbortError cleanly, and falls back to object URL download when false', async () => {
    const blob = new Blob(['png-bytes'], { type: 'image/png' });
    expect(shareCardFileName('2026-12-08')).toBe('castiron-workout-2026-12-08.png');

    // 1. canShare true -> navigator.share receives 1 PNG File
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    const canShareTrue = vi.fn().mockReturnValue(true);
    const resShared = await deliverShareCardPng({
      blob,
      day: '2026-12-08',
      title: 'Upper Power',
      nav: { canShare: canShareTrue, share: shareSpy },
    });
    expect(resShared).toEqual({ method: 'shared', fileName: 'castiron-workout-2026-12-08.png' });
    expect(shareSpy).toHaveBeenCalledTimes(1);
    const sharedArg = shareSpy.mock.calls[0]?.[0] as { files: File[]; title: string };
    expect(sharedArg.files).toHaveLength(1);
    expect(sharedArg.files[0]?.name).toBe('castiron-workout-2026-12-08.png');
    expect(sharedArg.files[0]?.type).toBe('image/png');

    // 2. Cancelled share (AbortError) -> returns cancelled without downloading
    const abortErr = new DOMException('User cancelled', 'AbortError');
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const resCancelled = await deliverShareCardPng({
      blob,
      day: '2026-12-08',
      title: 'Upper Power',
      nav: {
        canShare: vi.fn().mockReturnValue(true),
        share: vi.fn().mockRejectedValue(abortErr),
      },
    });
    expect(resCancelled).toEqual({
      method: 'cancelled',
      fileName: 'castiron-workout-2026-12-08.png',
    });
    expect(createUrlSpy).not.toHaveBeenCalled();

    // 3. canShare false -> download fallback calls createObjectURL, clicks anchor with filename, then revokeObjectURL
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const resDownload = await deliverShareCardPng({
      blob,
      day: '2026-12-08',
      title: 'Upper Power',
      nav: {
        canShare: vi.fn().mockReturnValue(false),
        share: vi.fn(),
      },
    });
    expect(resDownload).toEqual({
      method: 'downloaded',
      fileName: 'castiron-workout-2026-12-08.png',
    });
    expect(createUrlSpy).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-url');
  });
});

// ---------------------------------------------------------------------------------------------
// UI-refresh B7: the card follows the active theme through the `:root` tokens.
// ---------------------------------------------------------------------------------------------

const TOKENS_CSS = readFileSync(resolve(__dirname, '../../../ui/tokens.css'), 'utf8');

/** The `--name: value` declarations of the first rule whose selector is exactly `selector`. */
function tokenBlock(selector: string): Map<string, string> {
  const start = TOKENS_CSS.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No ${selector} block in tokens.css`);
  const end = TOKENS_CSS.indexOf('\n}', start);
  const body = TOKENS_CSS.slice(start, end);
  const out = new Map<string, string>();
  for (const match of body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) out.set(name, value.trim());
  }
  return out;
}

const PALETTE_TOKENS = [
  '--surface-canvas',
  '--surface-raised',
  '--border-subtle',
  '--text-primary',
  '--text-secondary',
  '--text-tertiary',
  '--accent',
  '--accent-soft',
  '--accent-text',
] as const;

const THEMES = [
  { name: 'light', tokens: tokenBlock(':root') },
  { name: 'dark', tokens: tokenBlock(":root[data-theme='dark']") },
] as const;

function relativeLuminance(colour: string): number {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour)?.[1];
  if (!hex) throw new Error(`Expected a #rrggbb token, got "${colour}"`);
  const channel = (offset: number) => {
    const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly colour: string;
}

interface DrawnText {
  readonly text: string;
  readonly colour: string;
  readonly background: string;
}

/**
 * A 2D context that records every filled shape (rects and closed paths, by their bounds) and, for
 * every `fillText`, the colour of the topmost filled shape under the text's anchor point.
 */
function makeGeometryContext(): {
  readonly ctx: CanvasRenderingContext2D;
  readonly drawn: DrawnText[];
} {
  const boxes: Box[] = [];
  const drawn: DrawnText[] = [];
  let path: { x: number; y: number }[] = [];
  const state = { fillStyle: '', textAlign: 'left' };
  const backgroundAt = (x: number, y: number): string => {
    for (let i = boxes.length - 1; i >= 0; i -= 1) {
      const b = boxes[i];
      if (b && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return b.colour;
    }
    throw new Error(`No background under (${String(x)}, ${String(y)})`);
  };
  const ctx = {
    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: string) {
      state.fillStyle = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: string) {
      state.textAlign = v;
    },
    font: '',
    strokeStyle: '',
    lineWidth: 1,
    textBaseline: 'top',
    fillRect: (x: number, y: number, w: number, h: number) => {
      boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h, colour: state.fillStyle });
    },
    beginPath: () => {
      path = [];
    },
    moveTo: (x: number, y: number) => {
      path.push({ x, y });
    },
    lineTo: (x: number, y: number) => {
      path.push({ x, y });
    },
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => {
      path.push({ x, y });
    },
    closePath: () => undefined,
    fill: () => {
      const xs = path.map((p) => p.x);
      const ys = path.map((p) => p.y);
      boxes.push({
        x0: Math.min(...xs),
        y0: Math.min(...ys),
        x1: Math.max(...xs),
        y1: Math.max(...ys),
        colour: state.fillStyle,
      });
    },
    stroke: () => undefined,
    measureText: (str: string) => ({ width: str.length * 16 }),
    fillText: (text: string, x: number, y: number) => {
      // Sample just inside the glyph box (textBaseline is top; right-aligned text ends at x).
      const sampleX = state.textAlign === 'right' ? x - 2 : x + 2;
      drawn.push({ text, colour: state.fillStyle, background: backgroundAt(sampleX, y + 2) });
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, drawn };
}

describe('[TR-11] share card follows the active theme (UI-refresh B7)', () => {
  afterEach(() => {
    for (const token of PALETTE_TOKENS) document.documentElement.style.removeProperty(token);
  });

  const data = {
    workoutName: 'Upper Power',
    day: '2026-12-08',
    dateText: 'Tue, Dec 8',
    durationText: '52 min',
    workingSetCount: 14,
    workingSetsText: '14',
    prCount: 2,
    prsText: '2',
    exercises: [
      { name: 'Barbell Bench Press', setCountText: '4 sets', bestSetText: '100 kg × 5' },
      { name: 'Barbell Back Squat', setCountText: '4 sets', bestSetText: '140 kg × 5' },
    ],
    extraExerciseCount: 1,
  };

  for (const theme of THEMES) {
    it(`reads the ${theme.name} theme from :root and draws every line at 4.5:1 or more`, () => {
      for (const token of PALETTE_TOKENS) {
        const value = theme.tokens.get(token);
        if (value === undefined) throw new Error(`${theme.name} theme lacks ${token}`);
        document.documentElement.style.setProperty(token, value);
      }

      const palette = readShareCardPalette();
      // The palette is the active theme's tokens, not a fixed (dark) set.
      expect(palette.surfaceCanvas).toBe(theme.tokens.get('--surface-canvas'));
      expect(palette.textPrimary).toBe(theme.tokens.get('--text-primary'));
      expect(palette.accentText).toBe(theme.tokens.get('--accent-text'));

      const { ctx, drawn } = makeGeometryContext();
      drawShareCardToContext(ctx, data, palette);

      expect(drawn.length).toBeGreaterThan(10);
      for (const line of drawn) {
        const ratio = contrastRatio(line.colour, line.background);
        expect(
          ratio,
          `"${line.text}" ${line.colour} on ${line.background} in ${theme.name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it('draws the two themes differently', () => {
    const [light, dark] = THEMES;
    expect(light.tokens.get('--surface-canvas')).not.toBe(dark.tokens.get('--surface-canvas'));
  });
});
