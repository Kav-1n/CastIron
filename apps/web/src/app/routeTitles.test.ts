import { describe, expect, it } from 'vitest';
import { pageTitle } from './navStack';
import { documentTitle, isCuratedTitle, sectionTitle } from './routeTitles';

describe('route titles', () => {
  it('keeps the document titles the shell has always used', () => {
    expect(documentTitle('/')).toBe('Today · Castiron');
    expect(documentTitle('/today')).toBe('Today · Castiron');
    expect(documentTitle('/food/2026-12-06/add')).toBe('Food · Castiron');
    expect(documentTitle('/food/library/foods/abc')).toBe('Food · Castiron');
    expect(documentTitle('/train/history')).toBe('Train · Castiron');
    expect(documentTitle('/train/workout/w1')).toBe('Train · Castiron');
    expect(documentTitle('/settings/units')).toBe('Settings · Castiron');
    expect(documentTitle('/data')).toBe('Export & Import · Castiron');
    expect(documentTitle('/more')).toBe('More · Castiron');
    expect(documentTitle('/welcome')).toBe('Castiron');
    expect(documentTitle('/onboarding/goal')).toBe('Castiron');
  });

  it('names each library list after its tab, so Back from an item says where it goes', () => {
    expect(sectionTitle('/food/library/foods')).toBe('Custom foods');
    expect(sectionTitle('/food/library/recipes')).toBe('Recipes');
    expect(sectionTitle('/food/library/meals')).toBe('Saved meals');
    expect(pageTitle('/food/library/foods', 'Food library')).toBe('Custom foods');
    expect(pageTitle('/food/library/meals', 'Food library')).toBe('Saved meals');
    expect(pageTitle('/food/library/foods/abc', 'Oat milk')).toBe('Oat milk');
    expect(sectionTitle('/food/library/foods/abc')).toBe('Food Library');
  });

  it('curates tab roots and dated pages and reads the heading elsewhere', () => {
    expect(isCuratedTitle('/today')).toBe(true);
    expect(isCuratedTitle('/food/2026-12-06')).toBe(true);
    expect(isCuratedTitle('/food/library')).toBe(true);
    expect(isCuratedTitle('/train')).toBe(true);
    expect(isCuratedTitle('/train/history')).toBe(false);
    expect(isCuratedTitle('/train/workout/w1')).toBe(false);
    expect(sectionTitle('/train/history')).toBe('History');
    expect(sectionTitle('/nowhere')).toBe('previous page');
  });
});
