import { Sun } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { SETTINGS_SECTION_IDS, type SettingsSectionId } from './contributions';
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
        { settingsSections: [{ id: 'general', title: 'General', Component: Dummy }] },
        { settingsSections: [{ id: 'general', title: 'Other', Component: Dummy }] },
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

  it('orders settings sections strictly by SETTINGS_SECTION_IDS and rejects unknown ids', () => {
    const ordered = buildRegistry([
      {
        settingsSections: [
          { id: 'storage', title: 'Storage', Component: Dummy },
          { id: 'diary', title: 'Diary', Component: Dummy },
          { id: 'general', title: 'General', Component: Dummy },
          { id: 'training', title: 'Training', Component: Dummy },
        ],
      },
    ]);
    expect(ordered.settingsSections.map((s) => s.id)).toEqual([
      'general',
      'diary',
      'training',
      'storage',
    ]);
    expect(SETTINGS_SECTION_IDS).toEqual([
      'general',
      'diary',
      'training',
      'equipment',
      'wellbeing',
      'privacy',
      'storage',
    ]);

    const bogusId = 'not-a-real-section' as SettingsSectionId;
    // Dev/test mode throws loudly on unknown section ids
    expect(() =>
      buildRegistry([{ settingsSections: [{ id: bogusId, title: 'Bogus', Component: Dummy }] }], {
        isProd: false,
      }),
    ).toThrow(/Unknown settings section id "not-a-real-section"/);

    // Production mode warns and skips the invalid entry while keeping valid ones
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const prodRegistry = buildRegistry(
        [
          {
            settingsSections: [
              { id: bogusId, title: 'Bogus', Component: Dummy },
              { id: 'privacy', title: 'Privacy', Component: Dummy },
            ],
          },
        ],
        { isProd: true },
      );
      expect(prodRegistry.settingsSections.map((s) => s.id)).toEqual(['privacy']);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unknown settings section id "not-a-real-section"'),
      );
    } finally {
      warnSpy.mockRestore();
    }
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

  it('supports palette-only commands without keys while still rejecting duplicate ids and blank keys', () => {
    const valid = buildRegistry([
      {
        commands: [
          { id: 'checkin.accept', label: 'Accept check-in', scope: '/check-in', run: noop },
          { id: 'checkin.keep', label: 'Keep current targets', scope: '/check-in', run: noop },
          { id: 'checkin.help', keys: 'h', label: 'Check-in help', scope: '/check-in', run: noop },
          { id: 'global.keyless', label: 'Global palette action', scope: 'global', run: noop },
        ],
      },
    ]);
    expect(valid.commands.map((c) => c.id)).toEqual([
      'checkin.accept',
      'checkin.keep',
      'checkin.help',
      'global.keyless',
    ]);
    expect(valid.commands[0]?.keys).toBeUndefined();
    expect(valid.commands[1]?.keys).toBeUndefined();
    expect(valid.commands[2]?.keys).toBe('h');

    // Duplicate keyless command id still throws
    expect(() =>
      buildRegistry([
        { commands: [{ id: 'checkin.accept', label: 'Accept', scope: '/check-in', run: noop }] },
        { commands: [{ id: 'checkin.accept', label: 'Accept 2', scope: '/targets', run: noop }] },
      ]),
    ).toThrow(/Duplicate command id "checkin\.accept"/);

    // Blank keys throw explicitly instead of registering an empty shortcut
    expect(() =>
      buildRegistry([
        {
          commands: [
            { id: 'checkin.blank', keys: '  ', label: 'Blank', scope: '/check-in', run: noop },
          ],
        },
      ]),
    ).toThrow('Command "checkin.blank" has blank keys; omit keys for a palette-only command.');

    expect(() =>
      buildRegistry([
        {
          commands: [
            { id: 'checkin.empty', keys: '', label: 'Empty', scope: '/check-in', run: noop },
          ],
        },
      ]),
    ).toThrow('Command "checkin.empty" has blank keys; omit keys for a palette-only command.');
  });

  it('collects synchronous useUpdateDeferral hooks and lazy loadUpdateDeferral loaders', () => {
    const syncHook = () => 'Update installs after your workout';
    const lazyLoader = () => Promise.resolve(() => null);
    const built = buildRegistry([
      { useUpdateDeferral: syncHook },
      { loadUpdateDeferral: lazyLoader },
    ]);
    expect(built.updateDeferrals).toEqual([syncHook]);
    expect(built.updateDeferralLoaders).toEqual([lazyLoader]);
  });
});
