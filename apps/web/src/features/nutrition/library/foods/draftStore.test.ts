import { afterEach, describe, expect, it } from 'vitest';
import { dropDraft, recallDraft, rememberDraft } from './draftStore';
import { emptyDraft } from './foodForm';

afterEach(() => {
  dropDraft('/food/library/foods/new');
  dropDraft('/food/library/foods/a');
});

describe('draftStore', () => {
  it('remembers a draft per key and recalls it', () => {
    const draft = { ...emptyDraft(), name: 'Half typed' };
    rememberDraft('/food/library/foods/new', draft);
    expect(recallDraft('/food/library/foods/new')).toBe(draft);
    expect(recallDraft('/food/library/foods/a')).toBeUndefined();
  });

  it('drops a draft on Save or Cancel', () => {
    rememberDraft('/food/library/foods/new', emptyDraft());
    dropDraft('/food/library/foods/new');
    expect(recallDraft('/food/library/foods/new')).toBeUndefined();
  });

  it('never writes to web storage', () => {
    rememberDraft('/food/library/foods/new', { ...emptyDraft(), name: 'Secret' });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
