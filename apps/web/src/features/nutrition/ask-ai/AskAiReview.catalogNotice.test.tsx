/**
 * CATALOG-NOTICE: Ask your AI's review shows the one "Food database is loading…" notice while the database loads,
 * matches again the rows that found nothing once it is ready, and waits for the first status read before matching.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, deleteDatabase, ensureMeta, getDb, useCatalogStatus } from '@/db';
import { todayDay } from '@/lib/dates';
import { extractAssistantFoodLines } from '@castiron/core/text';
import { noMatchText } from '../add/multiAdd';
import { CATALOG_LOADING_SHORT_TEXT } from '../search/catalogBanner';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { AskAiReview, CATALOG_STATUS_WAIT_MS } from './AskAiReview';
import type { FoundAnswer } from './PasteStep';
import { CHICKEN, RICE } from './test/support';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCatalogStatus: vi.fn(),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
  announceAssertive: vi.fn(),
}));

const DAY = todayDay();

const ANSWER_TEXT = [
  '```text',
  'Cooked white rice – 180 g',
  'Roasted chicken breast – 150 g',
  '```',
].join('\n');

function answerOf(text: string): FoundAnswer {
  const result = extractAssistantFoodLines(text);
  if (!result.ok) throw new Error(result.error);
  return result;
}

function hitFor(food: typeof RICE): SearchHit {
  return {
    kind: 'catalog',
    id: food.foodKey,
    food,
    category: 'x',
    score: 1,
  } as unknown as SearchHit;
}

/** While the database loads only rice is indexed; once it is ready (after `refresh`) chicken is too. */
function installClient() {
  const state = { indexed: false, matchCalls: [] as string[][] };
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: (query: string) => Promise.resolve({ query, hits: [], total: 0 }),
    matchLines: ((queries: readonly string[]) => {
      state.matchCalls.push([...queries]);
      return Promise.resolve(
        queries.map((query) =>
          /rice/.test(query)
            ? hitFor(RICE)
            : state.indexed && /chicken/.test(query)
              ? hitFor(CHICKEN)
              : null,
        ),
      );
    }) as unknown as SearchClient['matchLines'],
    setUsage: () => Promise.resolve(),
    refresh: () => {
      state.indexed = true;
      return Promise.resolve(true);
    },
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(client);
  return state;
}

const UNKNOWN = { status: 'loading', release: null, source: null, resolved: false } as const;
const LOADING = { status: 'loading', release: null, source: null, resolved: true } as const;
const READY = { status: 'ready', release: '2026.10', source: 'full', resolved: true } as const;

let catalog: { status: string; release: string | null; source: string | null; resolved: boolean };

beforeEach(async () => {
  closeDb();
  await deleteDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  Element.prototype.scrollIntoView = vi.fn();
  catalog = { ...LOADING };
  vi.mocked(useCatalogStatus).mockImplementation(
    () => catalog as unknown as ReturnType<typeof useCatalogStatus>,
  );
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
  closeDb();
});

const notices = () => screen.queryAllByText(/Food database is loading/);
const addAll = () => screen.getByRole('button', { name: /^Add all \(/ }).textContent;

function renderReview() {
  const answer = answerOf(ANSWER_TEXT);
  const view = () => (
    <AskAiReview
      answer={answer}
      day={DAY}
      today={DAY}
      sectionId={null}
      where="Lunch"
      energyUnit="kcal"
      numbersLight={false}
      onSaved={() => undefined}
    />
  );
  const utils = render(view());
  return {
    setCatalog(next: typeof catalog) {
      catalog = { ...next };
      utils.rerender(view());
    },
  };
}

describe('Ask your AI review: "Food database is loading…" (CATALOG-NOTICE)', () => {
  it('waits for the first status read, then shows one notice and re-matches the stale row once ready', async () => {
    catalog = { ...UNKNOWN };
    const state = installClient();
    const view = renderReview();
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.matchCalls).toEqual([]);
    expect(notices()).toHaveLength(0);

    view.setCatalog(LOADING);
    expect(await screen.findByText(noMatchText('Roasted chicken breast'))).toBeInTheDocument();
    expect(state.matchCalls).toHaveLength(1);
    expect(notices()).toHaveLength(1);
    expect(screen.getByText(CATALOG_LOADING_SHORT_TEXT)).toBeInTheDocument();
    expect(addAll()).toBe('Add all (1)');

    view.setCatalog(READY);
    expect(await screen.findByText(CHICKEN.name)).toBeInTheDocument();
    expect(state.matchCalls[1]).toEqual(['Roasted chicken breast']);
    expect(notices()).toHaveLength(0);
    expect(addAll()).toBe('Add all (2)');
  });

  it('matches once, with no notice, when the database is ready from the start', async () => {
    catalog = { ...READY };
    const state = installClient();
    renderReview();
    await waitFor(() => {
      expect(addAll()).toBe('Add all (1)');
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.matchCalls).toHaveLength(1);
    expect(screen.getByText(noMatchText('Roasted chicken breast'))).toBeInTheDocument();
    expect(notices()).toHaveLength(0);
  });

  it('matches without the status when its first read never answers, and re-matches once it is ready', async () => {
    catalog = { ...UNKNOWN };
    const state = installClient();
    const view = renderReview();
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.matchCalls).toEqual([]);

    // The read hangs: after the wait the rows come anyway, with no notice while the status is unknown.
    await waitFor(
      () => {
        expect(addAll()).toBe('Add all (1)');
      },
      { timeout: CATALOG_STATUS_WAIT_MS + 2000 },
    );
    expect(state.matchCalls).toHaveLength(1);
    expect(screen.getByText(noMatchText('Roasted chicken breast'))).toBeInTheDocument();
    expect(notices()).toHaveLength(0);

    // The worker indexed the loaded database by itself; the row that found nothing is matched again.
    state.indexed = true;
    view.setCatalog(READY);
    expect(await screen.findByText(CHICKEN.name)).toBeInTheDocument();
    expect(state.matchCalls[1]).toEqual(['Roasted chicken breast']);
    expect(notices()).toHaveLength(0);
    expect(addAll()).toBe('Add all (2)');
  });
});
