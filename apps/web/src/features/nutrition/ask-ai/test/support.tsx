/**
 * Test support for the Ask your AI component tests: browser-API fakes (share, clipboard, ClipboardItem, matchMedia,
 * object URLs) and a fake food search. Test-only; not part of the shipped bundle.
 */
import { vi, type Mock } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../../search/client';

export const RICE = catalogLoggable({
  key: 'usda:168878',
  fdcId: 168878,
  source: 'sr',
  name: 'Rice, white, cooked',
  aliases: [],
  category: 'Cereal grains',
  basis: 'g',
  nutrients: { energyKcal: 130, proteinG: 2.7 },
  portions: [{ label: '1 cup', amount: 158 }],
});

export const CHICKEN = catalogLoggable({
  key: 'usda:171477',
  fdcId: 171477,
  source: 'sr',
  name: 'Chicken breast, grilled',
  aliases: [],
  category: 'Poultry',
  basis: 'g',
  nutrients: { energyKcal: 165, proteinG: 31 },
  portions: [{ label: '1 breast', amount: 172 }],
});

export const OLIVE_OIL = catalogLoggable({
  key: 'usda:171413',
  fdcId: 171413,
  source: 'sr',
  name: 'Oil, olive',
  aliases: [],
  category: 'Fats and oils',
  basis: 'g',
  nutrients: { energyKcal: 884, fatG: 100 },
  portions: [{ label: '1 tbsp', amount: 13.5 }],
});

function hitFor(food: typeof RICE): SearchHit {
  return {
    kind: 'catalog',
    id: food.foodKey,
    food,
    category: 'x',
    score: 1,
  } as unknown as SearchHit;
}

/** Matches queries that mention rice or chicken; anything else (for example `gochujang`) has no match. */
export type MatchLinesMock = Mock<(queries: readonly string[]) => Promise<(SearchHit | null)[]>>;

export function installFakeSearch(): MatchLinesMock {
  const matchLines: MatchLinesMock = vi.fn((queries: readonly string[]) =>
    Promise.resolve(
      queries.map((query) =>
        /rice/i.test(query)
          ? hitFor(RICE)
          : /chicken/i.test(query)
            ? hitFor(CHICKEN)
            : /oil/i.test(query)
              ? hitFor(OLIVE_OIL)
              : null,
      ),
    ),
  );
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: (query: string) => Promise.resolve({ query, hits: [], total: 0 }),
    matchLines: matchLines as unknown as SearchClient['matchLines'],
    setUsage: () => Promise.resolve(),
    refresh: () => Promise.resolve(true),
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(client);
  return matchLines;
}

export interface BrowserFakes {
  /** Every call, in call order: `writeText`, `share`, `write`, `readText`. */
  readonly calls: string[];
  readonly writeText: Mock<(text: string) => Promise<void>>;
  readonly readText: Mock<() => Promise<string>>;
  readonly write: Mock<(items: unknown[]) => Promise<void>>;
  readonly share: Mock<(data: ShareData) => Promise<void>>;
  readonly canShare: Mock<(data?: ShareData) => boolean>;
  readonly createObjectURL: Mock<(object: Blob) => string>;
  readonly revokeObjectURL: Mock<(url: string) => void>;
  readonly scrollIntoView: Mock<(arg?: boolean | ScrollIntoViewOptions) => void>;
  /** Every `ClipboardItem` constructed, with the data it was given. */
  readonly items: { readonly data: Record<string, unknown> }[];
}

export interface BrowserOptions {
  /** `(pointer: coarse)` matches. */
  readonly coarse?: boolean;
  /** `(min-width: 1024px)` matches. */
  readonly desktop?: boolean;
  /** `(prefers-reduced-motion: reduce)` matches. */
  readonly reducedMotion?: boolean;
  /** `canShare` result. */
  readonly canShare?: boolean;
  /** `ClipboardItem` and `clipboard.write` exist. */
  readonly canWriteImage?: boolean;
  /** `clipboard.writeText` and `readText` exist. */
  readonly clipboardText?: boolean;
}

function defineNavigator(name: string, value: unknown): void {
  Object.defineProperty(navigator, name, { value, configurable: true, writable: true });
}

/** Installs the fakes; call `restoreBrowser()` after each test. */
export function installBrowser(options: BrowserOptions = {}): BrowserFakes {
  const {
    coarse = false,
    desktop = false,
    reducedMotion = false,
    canShare = true,
    canWriteImage = true,
  } = options;
  const clipboardText = options.clipboardText ?? true;
  const calls: string[] = [];
  const items: { readonly data: Record<string, unknown> }[] = [];
  const writeText = vi.fn<(text: string) => Promise<void>>(() => {
    calls.push('writeText');
    return Promise.resolve();
  });
  const readText = vi.fn<() => Promise<string>>(() => {
    calls.push('readText');
    return Promise.resolve('');
  });
  const write = vi.fn<(items: unknown[]) => Promise<void>>(() => {
    calls.push('write');
    return Promise.resolve();
  });
  const share = vi.fn<(data: ShareData) => Promise<void>>(() => {
    calls.push('share');
    return Promise.resolve();
  });
  const canShareMock = vi.fn<(data?: ShareData) => boolean>(() => canShare);
  let created = 0;
  const createObjectURL = vi.fn<(object: Blob) => string>(() => {
    created += 1;
    return `blob:fake-${String(created)}`;
  });
  const revokeObjectURL = vi.fn<(url: string) => void>();

  const clipboard: Record<string, unknown> = {};
  if (clipboardText) {
    clipboard['writeText'] = writeText;
    clipboard['readText'] = readText;
  }
  if (canWriteImage) clipboard['write'] = write;
  defineNavigator('clipboard', clipboard);
  defineNavigator('share', share);
  defineNavigator('canShare', canShareMock);

  class FakeClipboardItem {
    readonly data: Record<string, unknown>;
    constructor(data: Record<string, unknown>) {
      this.data = data;
      items.push({ data });
    }
  }
  if (canWriteImage) {
    (window as unknown as { ClipboardItem?: unknown }).ClipboardItem = FakeClipboardItem;
  } else {
    delete (window as unknown as { ClipboardItem?: unknown }).ClipboardItem;
  }

  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('pointer: coarse')
        ? coarse
        : query.includes('min-width: 1024px')
          ? desktop
          : query.includes('prefers-reduced-motion')
            ? reducedMotion
            : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }) as unknown as MediaQueryList;

  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
  // jsdom has no layout; scrolling into view is a no-op.
  const scrollIntoView = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
  Element.prototype.scrollIntoView = scrollIntoView;

  return {
    calls,
    writeText,
    readText,
    write,
    share,
    canShare: canShareMock,
    createObjectURL,
    revokeObjectURL,
    scrollIntoView,
    items,
  };
}

export function restoreBrowser(): void {
  const target = navigator as unknown as Record<string, unknown>;
  delete target['clipboard'];
  delete target['share'];
  delete target['canShare'];
  delete (window as unknown as { ClipboardItem?: unknown }).ClipboardItem;
  delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  setSearchClientForTests(null);
}

/** A photo as `preparePhoto` returns it. */
export function preparedPhoto(): { ok: true; photo: File; width: number; height: number } {
  return {
    ok: true,
    photo: new File(['jpeg'], 'castiron-meal.jpg', { type: 'image/jpeg' }),
    width: 1365,
    height: 2048,
  };
}

/** An answer in the shape the prompt asks for: a code block and a total outside it. */
export const ANSWER = [
  "Here's my best estimate for this plate:",
  '',
  '```text',
  'Cooked white rice – ~180 g',
  'Olive oil – 1 tbsp (about 14 g)',
  'Roasted chicken breast – 150 g (31 g protein, 260 kcal)',
  'Gochujang – 15 g',
  'Steamed carrots (35 kcal)',
  '```',
  '',
  'Total: ~710 kcal. Portions are estimates from the photo.',
].join('\n');

/** An answer whose notes carry labelled energy, with and without a unit, in kcal and in kJ. */
export const LABELLED_ANSWER = [
  '```text',
  'Cooked white rice – 200 g (kcal: 230 kcal)',
  'Roasted chicken breast – 150 g (calories: 260 kcal)',
  'Olive oil – 14 g (energy: 120 kJ)',
  'Steamed carrots (calories: 35 kcal)',
  'Soup (kcal: 180 kcal)',
  'Total: ~690 kJ',
  '```',
].join('\n');
