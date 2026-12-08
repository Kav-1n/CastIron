import { createContext, useContext } from 'react';
import type { AnyRoute } from '@tanstack/react-router';
import { contributions as accountContributions } from '@/features/account';
import { contributions as bodyContributions } from '@/features/body';
import { contributions as nutritionContributions } from '@/features/nutrition';
import { contributions as onboardingContributions } from '@/features/onboarding';
import { contributions as progressContributions } from '@/features/progress';
import { contributions as settingsContributions } from '@/features/settings';
import { contributions as targetsContributions } from '@/features/targets';
import { contributions as todayContributions } from '@/features/today';
import { contributions as trainingContributions } from '@/features/training';
import {
  SETTINGS_SECTION_IDS,
  type CommandContribution,
  type CommandScope,
  type FeatureContributions,
  type InitialRouteRedirect,
  type MoreLinkContribution,
  type QuickActionContribution,
  type SettingsSectionContribution,
  type ShellSlotContribution,
  type TodayCardContribution,
  type UpdateDeferralHook,
  type UpdateDeferralLoader,
} from './contributions';

const SETTINGS_SECTION_ORDER = new Map<string, number>(
  SETTINGS_SECTION_IDS.map((id, index) => [id, index]),
);

/** Built-in global shortcut keys reserved by the shell (checked for clashes with feature commands). */
export const SHELL_RESERVED_SHORTCUTS: readonly {
  readonly id: string;
  readonly keys: string;
  readonly scope: CommandScope;
}[] = [
  { id: 'shell.shortcuts', keys: '?', scope: 'global' },
  { id: 'shell.palette', keys: 'Mod+K', scope: 'global' },
  { id: 'shell.goToday', keys: 'g t', scope: 'global' },
  { id: 'shell.goFood', keys: 'g f', scope: 'global' },
  { id: 'shell.goTrain', keys: 'g w', scope: 'global' },
  { id: 'shell.goProgress', keys: 'g p', scope: 'global' },
  { id: 'shell.goBody', keys: 'g b', scope: 'global' },
  { id: 'shell.goSettings', keys: 'g s', scope: 'global' },
];

export interface AppRegistry {
  readonly routeFactories: readonly ((parent: AnyRoute) => readonly AnyRoute[])[];
  readonly todayCards: readonly TodayCardContribution[];
  readonly quickActions: readonly QuickActionContribution[];
  readonly settingsSections: readonly SettingsSectionContribution[];
  readonly shellSlots: readonly ShellSlotContribution[];
  readonly commands: readonly CommandContribution[];
  readonly moreLinks: readonly MoreLinkContribution[];
  readonly initialRouteRedirects: readonly InitialRouteRedirect[];
  readonly updateDeferrals: readonly UpdateDeferralHook[];
  readonly updateDeferralLoaders: readonly UpdateDeferralLoader[];
}

function normalizeSingleToken(token: string): string {
  const trimmed = token.trim();
  if (/^[a-zA-Z]$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^(enter|escape|tab|space|backspace|delete)$/i.test(trimmed)) return trimmed.toLowerCase();
  return trimmed;
}

/** Canonicalizes a keybinding string (e.g. `'Mod+K'` -> `'mod+k'`, `'G T'` -> `'g t'`, `'?'` -> `'?'`). */
export function normalizeKeyCombo(keys: string): string {
  const trimmed = keys.trim();
  if (trimmed.includes(' ')) {
    return trimmed
      .split(/\s+/)
      .map((part) => normalizeSingleToken(part))
      .join(' ');
  }
  if (trimmed.includes('+') && trimmed.length > 1) {
    const parts = trimmed.split('+').map((p) => p.trim());
    const key = parts.pop() ?? '';
    const mods = parts.map((m) => m.toLowerCase()).sort();
    return [...mods, normalizeSingleToken(key)].join('+');
  }
  return normalizeSingleToken(trimmed);
}

function normalizeScopePrefix(scope: CommandScope): string {
  if (scope === 'global') return 'global';
  return scope.length > 1 && scope.endsWith('/') ? scope.slice(0, -1) : scope;
}

/** True when two command scopes can ever be active at the same pathname. */
export function scopesOverlap(a: CommandScope, b: CommandScope): boolean {
  const na = normalizeScopePrefix(a);
  const nb = normalizeScopePrefix(b);
  if (na === 'global' || nb === 'global') return true;
  if (na === nb) return true;
  return na.startsWith(`${nb}/`) || nb.startsWith(`${na}/`);
}

function keysConflict(a: string, b: string): boolean {
  if (a === b) return true;
  // A single key `'g'` conflicts with a chord `'g t'` (prefix collision).
  if (b.startsWith(`${a} `) || a.startsWith(`${b} `)) return true;
  return false;
}

function assertUniqueId(seen: Set<string>, id: string, kind: string): void {
  if (seen.has(id)) {
    throw new Error(`Duplicate ${kind} id "${id}" in feature contributions registry.`);
  }
  seen.add(id);
}

/**
 * Builds and validates a registry from an array of feature contributions.
 * Throws when two contributions register the same id (settings section, Today card, quick action,
 * command, or shell slot), when a settings section uses an unknown id in dev/test (warns and skips
 * in production), when a command specifies blank keys, or when two keyed commands register
 * conflicting keys in overlapping scopes. Commands that omit `keys` are palette-only (no shortcut
 * binding or clash check).
 */
export function buildRegistry(
  contributionsList: readonly FeatureContributions[],
  options: { readonly includeShellReserved?: boolean; readonly isProd?: boolean } = {},
): AppRegistry {
  const { includeShellReserved = true, isProd = import.meta.env.PROD } = options;

  const routeFactories: ((parent: AnyRoute) => readonly AnyRoute[])[] = [];
  const todayCards: TodayCardContribution[] = [];
  const quickActions: QuickActionContribution[] = [];
  const settingsSections: SettingsSectionContribution[] = [];
  const shellSlots: ShellSlotContribution[] = [];
  const commands: CommandContribution[] = [];
  const moreLinks: MoreLinkContribution[] = [];
  const initialRouteRedirects: InitialRouteRedirect[] = [];
  const updateDeferrals: UpdateDeferralHook[] = [];
  const updateDeferralLoaders: UpdateDeferralLoader[] = [];

  const seenTodayCards = new Set<string>();
  const seenQuickActions = new Set<string>();
  const seenSettingsSections = new Set<string>();
  const seenShellSlots = new Set<string>();
  const seenCommands = new Set<string>();
  const seenMoreLinks = new Set<string>();

  const registeredBindings: {
    readonly id: string;
    readonly normalizedKeys: string;
    readonly rawKeys: string;
    readonly scope: CommandScope;
  }[] = [];

  const registerBinding = (id: string, rawKeys: string, scope: CommandScope) => {
    const normalizedKeys = normalizeKeyCombo(rawKeys);
    for (const existing of registeredBindings) {
      if (
        scopesOverlap(existing.scope, scope) &&
        keysConflict(existing.normalizedKeys, normalizedKeys)
      ) {
        throw new Error(
          `Shortcut key clash between "${existing.id}" (${existing.rawKeys} in ${existing.scope}) and "${id}" (${rawKeys} in ${scope}).`,
        );
      }
    }
    registeredBindings.push({ id, normalizedKeys, rawKeys, scope });
  };

  if (includeShellReserved) {
    for (const reserved of SHELL_RESERVED_SHORTCUTS) {
      seenCommands.add(reserved.id);
      registerBinding(reserved.id, reserved.keys, reserved.scope);
    }
  }

  for (const contrib of contributionsList) {
    if (contrib.routes) routeFactories.push(contrib.routes);
    if (contrib.initialRouteRedirect) initialRouteRedirects.push(contrib.initialRouteRedirect);
    if (contrib.useUpdateDeferral) updateDeferrals.push(contrib.useUpdateDeferral);
    if (contrib.loadUpdateDeferral) updateDeferralLoaders.push(contrib.loadUpdateDeferral);

    for (const card of contrib.todayCards ?? []) {
      assertUniqueId(seenTodayCards, card.id, 'Today card');
      todayCards.push(card);
    }

    for (const action of contrib.quickActions ?? []) {
      assertUniqueId(seenQuickActions, action.id, 'quick action');
      quickActions.push(action);
      if (action.shortcut) {
        const commandId = `quickAction.${action.id}`;
        assertUniqueId(seenCommands, commandId, 'command');
        registerBinding(commandId, action.shortcut, 'global');
        commands.push({
          id: commandId,
          keys: action.shortcut,
          label: action.label,
          scope: 'global',
          run: async (ctx) => {
            if (action.run) {
              await action.run(ctx);
            } else if (action.to) {
              await ctx.navigate(action.to);
            }
          },
        });
      }
    }

    for (const section of contrib.settingsSections ?? []) {
      const id = section.id as string;
      if (!SETTINGS_SECTION_ORDER.has(id)) {
        const message = `Unknown settings section id "${id}". Expected one of: ${SETTINGS_SECTION_IDS.join(', ')}.`;
        if (!isProd) {
          throw new Error(message);
        }
        console.warn(message);
        continue;
      }
      assertUniqueId(seenSettingsSections, section.id, 'settings section');
      settingsSections.push(section);
    }

    for (const slot of contrib.shellSlots ?? []) {
      assertUniqueId(seenShellSlots, slot.id, 'shell slot');
      shellSlots.push(slot);
    }

    for (const cmd of contrib.commands ?? []) {
      assertUniqueId(seenCommands, cmd.id, 'command');
      if (cmd.keys !== undefined) {
        if (cmd.keys.trim() === '') {
          throw new Error(
            `Command "${cmd.id}" has blank keys; omit keys for a palette-only command.`,
          );
        }
        registerBinding(cmd.id, cmd.keys, cmd.scope);
      }
      commands.push(cmd);
    }

    for (const link of contrib.moreLinks ?? []) {
      assertUniqueId(seenMoreLinks, link.id, 'More link');
      moreLinks.push(link);
    }
  }

  todayCards.sort((a, b) => a.order - b.order);
  quickActions.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  settingsSections.sort(
    (a, b) =>
      (SETTINGS_SECTION_ORDER.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (SETTINGS_SECTION_ORDER.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
  shellSlots.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  moreLinks.sort((a, b) => a.order - b.order);

  return {
    routeFactories,
    todayCards,
    quickActions,
    settingsSections,
    shellSlots,
    commands,
    moreLinks,
    initialRouteRedirects,
    updateDeferrals,
    updateDeferralLoaders,
  };
}

/** All feature contributions collected in one place (ARCH §3.4). */
export const ALL_FEATURE_CONTRIBUTIONS: readonly FeatureContributions[] = [
  todayContributions,
  nutritionContributions,
  trainingContributions,
  progressContributions,
  bodyContributions,
  onboardingContributions,
  targetsContributions,
  settingsContributions,
  accountContributions,
];

export const appRegistry: AppRegistry = buildRegistry(ALL_FEATURE_CONTRIBUTIONS);

export const RegistryContext = createContext<AppRegistry>(appRegistry);

export function useAppRegistry(): AppRegistry {
  return useContext(RegistryContext);
}
