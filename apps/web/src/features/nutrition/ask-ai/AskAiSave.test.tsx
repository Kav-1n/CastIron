/**
 * Ask your AI saving against the real repositories (fake-indexeddb): the entries that land in `diaryEntries`, and
 * Undo. The page tests mock `@/db`; this one doesn't, so it checks the stored shape.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, deleteDatabase, ensureMeta, getDb, listByDay } from '@/db';
import { todayDay } from '@/lib/dates';
import { pushToast } from '@/ui/Toast';
import { extractAssistantFoodLines } from '@castiron/core/text';
import { setSearchClientForTests } from '../search/client';
import { AskAiReview } from './AskAiReview';
import type { FoundAnswer } from './PasteStep';
import { ANSWER, installFakeSearch } from './test/support';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
  announceAssertive: vi.fn(),
}));

const DAY = todayDay();

function answerOf(text: string): FoundAnswer {
  const result = extractAssistantFoodLines(text);
  if (!result.ok) throw new Error(result.error);
  return result;
}

beforeEach(async () => {
  closeDb();
  await deleteDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  installFakeSearch();
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(pushToast).mockClear();
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
  closeDb();
});

function renderReview(onSaved: () => void = () => undefined) {
  return render(
    <AskAiReview
      answer={answerOf(ANSWER)}
      day={DAY}
      today={DAY}
      sectionId={null}
      where="Lunch"
      energyUnit="kcal"
      numbersLight={false}
      onSaved={onSaved}
    />,
  );
}

describe('Ask your AI saving, stored', () => {
  it('stores one entry per ready row, each an estimate, all in one AI estimate group', async () => {
    const onSaved = vi.fn();
    renderReview(onSaved);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    const entries = await listByDay('diaryEntries', DAY);
    expect(entries).toHaveLength(3);
    expect(entries.every((entry) => entry.flags.estimated)).toBe(true);
    expect(entries.every((entry) => !entry.flags.checkLabel)).toBe(true);
    const groups = new Set(entries.map((entry) => entry.group?.id));
    expect(groups.size).toBe(1);
    expect(entries.every((entry) => entry.group?.label === 'AI estimate')).toBe(true);
    expect([...groups][0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(entries.map((entry) => entry.name).sort()).toEqual([
      'Chicken breast, grilled',
      'Oil, olive',
      'Rice, white, cooked',
    ]);
    // Energy comes from the matched food at the written amount, never from the answer text (260 kcal for chicken).
    const chicken = entries.find((entry) => entry.name.startsWith('Chicken'));
    expect(chicken?.totals.energyKcal).toBeCloseTo(165 * 1.5, 5);
  });

  it('Undo removes every saved entry', async () => {
    renderReview();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add all (3)' }));
    await waitFor(async () => {
      expect(await listByDay('diaryEntries', DAY)).toHaveLength(3);
    });
    const toast = vi.mocked(pushToast).mock.calls.at(-1)?.[0] as {
      action: { onAction: () => void | Promise<void> };
    };
    await toast.action.onAction();
    await waitFor(async () => {
      expect(await listByDay('diaryEntries', DAY)).toHaveLength(0);
    });
  });

  it('a second review saved later is its own group', async () => {
    const first = renderReview();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add all (3)' }));
    await waitFor(async () => {
      expect(await listByDay('diaryEntries', DAY)).toHaveLength(3);
    });
    first.unmount();
    renderReview();
    await user.click(await screen.findByRole('button', { name: 'Add all (3)' }));
    await waitFor(async () => {
      expect(await listByDay('diaryEntries', DAY)).toHaveLength(6);
    });
    const entries = await listByDay('diaryEntries', DAY);
    expect(new Set(entries.map((entry) => entry.group?.id)).size).toBe(2);
  });
});
