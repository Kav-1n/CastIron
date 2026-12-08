import { describe, expect, it } from 'vitest';
import { askAiRoute, parseAskAiSearch } from './routes';
import { parseAddFoodSearch } from '../routes';

describe('parseAskAiSearch', () => {
  it('keeps a section id', () => {
    expect(parseAskAiSearch({ section: 'abc-123' })).toEqual({ section: 'abc-123' });
  });

  it('turns an empty, missing, over-long or non-text section into undefined', () => {
    expect(parseAskAiSearch({ section: '' }).section).toBeUndefined();
    expect(parseAskAiSearch({}).section).toBeUndefined();
    expect(parseAskAiSearch({ section: 'x'.repeat(201) }).section).toBeUndefined();
    expect(parseAskAiSearch({ section: 'x'.repeat(200) }).section).toBe('x'.repeat(200));
    expect(parseAskAiSearch({ section: { a: 1 } }).section).toBeUndefined();
    expect(parseAskAiSearch({ section: ['a'] }).section).toBeUndefined();
    expect(parseAskAiSearch({ section: null }).section).toBeUndefined();
  });

  it('reads a number or boolean the router already decoded as its text', () => {
    expect(parseAskAiSearch({ section: 12 }).section).toBe('12');
    expect(parseAskAiSearch({ section: true }).section).toBe('true');
    expect(parseAskAiSearch({ section: Number.NaN }).section).toBeUndefined();
  });

  it('drops every other key: nothing about the meal travels in the URL', () => {
    const parsed = parseAskAiSearch({
      section: 's',
      q: 'rice',
      answer: 'x',
      photo: 'y',
      tab: 'quick',
    });
    expect(Object.keys(parsed)).toEqual(['section']);
  });

  it('always returns the section key, so a stale URL value is overwritten', () => {
    expect('section' in parseAskAiSearch({ other: 1 })).toBe(true);
  });

  it('reads a section the same way Add Food does', () => {
    for (const section of ['s1', '', 'x'.repeat(201), 5]) {
      expect(parseAskAiSearch({ section }).section).toBe(parseAddFoodSearch({ section }).section);
    }
  });
});

describe('askAiRoute', () => {
  it('is the ask-ai child of the day route, in the pane layout, with the parser', () => {
    const parent = { id: '/food/$day' } as never;
    const route = askAiRoute(parent) as unknown as {
      options: {
        path: string;
        staticData: { foodLayout: string };
        validateSearch: unknown;
        getParentRoute: () => unknown;
        component: unknown;
      };
    };
    expect(route.options.path).toBe('ask-ai');
    expect(route.options.staticData).toEqual({ foodLayout: 'pane' });
    expect(route.options.validateSearch).toBe(parseAskAiSearch);
    expect(route.options.getParentRoute()).toBe(parent);
    expect(route.options.component).toBeTruthy();
  });
});
