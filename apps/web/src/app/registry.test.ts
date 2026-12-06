import { Sun } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { appRegistry, buildRegistry, normalizeKeyCombo, scopesOverlap } from './registry';

const Dummy = () => null;
const noop = () => {};

describe('app/registry', () => {
  it('assembles the default app registry without conflicts', () => {
    expect(appRegistry).toBeDefined();
    expect(Array.isArray(appRegistry.settingsSections)).toBe(true);
    expect(Array.isArray(appRegistry.todayCards)).toBe(true);
  });

  it('normalizes key combos and checks scope overlap accurately', () => {
    expect(normalizeKeyCombo('Mod+K')).toBe('mod+k');
    expect(normalizeKeyCombo('G T')).toBe('g t');
    expect(normalizeKeyCombo('?')).toBe('?');

    expect(scopesOverlap('global', '/food')).toBe(true);
    expect(scopesOverlap('/food', '/food/2026-12-06')).toBe(true);
    expect(scopesOverlap('/food', '/train')).toBe(false);
    expect(scopesOverlap('/food', '/foodie')).toBe(false);
  });

  it('throws on duplicate settings section, Today card, quick action, shell slot, and command ids', () => {
    expect(() =>
      buildRegistry([
        { settingsSections: [{ id: 'general', title: 'General', order: 1, Component: Dummy }] },
        { settingsSections: [{ id: 'general', title: 'Other', order: 2, Component: Dummy }] },
      ]),
    ).toThrow(/Duplicate settings section id "general"/);

    expect(() =>
      buildRegistry([
        { todayCards: [{ id: 'nutrition', title: 'Nutrition', order: 20, Component: Dummy }] },
        { todayCards: [{ id: 'nutrition', title: 'Dup', order: 30, Component: Dummy }] },
      ]),
    ).toThrow(/Duplicate Today card id "nutrition"/);

    expect(() =>
      buildRegistry([
        { quickActions: [{ id: 'log', label: 'Log', icon: Sun, to: '/food' }] },
        { quickActions: [{ id: 'log', label: 'Log 2', icon: Sun, to: '/food' }] },
      ]),
    ).toThrow(/Duplicate quick action id "log"/);

    expect(() =>
      buildRegistry([
        { shellSlots: [{ id: 'bar', area: 'floating', Component: Dummy }] },
        { shellSlots: [{ id: 'bar', area: 'floating', Component: Dummy }] },
      ]),
    ).toThrow(/Duplicate shell slot id "bar"/);

    expect(() =>
      buildRegistry([
        { commands: [{ id: 'cmd.a', keys: 'x', label: 'A', scope: '/food', run: noop }] },
        { commands: [{ id: 'cmd.a', keys: 'y', label: 'B', scope: '/train', run: noop }] },
      ]),
    ).toThrow(/Duplicate command id "cmd.a"/);
  });

  it('allows reusing the same key across disjoint scopes, and throws on overlapping clashes', () => {
    const valid = buildRegistry([
      {
        commands: [
          { id: 'food.new', keys: 'n', label: 'Focus add food', scope: '/food', run: noop },
        ],
      },
      { commands: [{ id: 'train.new', keys: 'n', label: 'New note', scope: '/train', run: noop }] },
    ]);
    expect(valid.commands).toHaveLength(2);

    // global vs /food clash
    expect(() =>
      buildRegistry([
        {
          commands: [{ id: 'global.n', keys: 'n', label: 'Global N', scope: 'global', run: noop }],
        },
        { commands: [{ id: 'food.n', keys: 'n', label: 'Food N', scope: '/food', run: noop }] },
      ]),
    ).toThrow(/Shortcut key clash/);

    // quickAction shortcut counts as a global command and clashes with scoped command
    expect(() =>
      buildRegistry([
        {
          quickActions: [
            { id: 'qa.quick', label: 'Quick add', icon: Sun, shortcut: 'q', run: noop },
          ],
        },
        { commands: [{ id: 'food.q', keys: 'q', label: 'Food Q', scope: '/food', run: noop }] },
      ]),
    ).toThrow(/Shortcut key clash/);

    // Clashing with reserved shell shortcuts (`g t` or prefix `g`)
    expect(() =>
      buildRegistry([
        { commands: [{ id: 'bad.g', keys: 'g', label: 'Bare g', scope: '/food', run: noop }] },
      ]),
    ).toThrow(/Shortcut key clash/);
  });
});
