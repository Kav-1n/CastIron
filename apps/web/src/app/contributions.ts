import type { ComponentType } from 'react';
import type { AnyRoute } from '@tanstack/react-router';

/**
 * Fixed Settings section slugs in canonical order (D1 `screens/account-settings-data.md`).
 * Each slug has a single owning feature task:
 * - `general`, `privacy`, `storage`: B8
 * - `diary`: B5a
 * - `training`, `equipment`: B6a
 * - `wellbeing`: B7a1
 */
export const SETTINGS_SECTION_IDS = [
  'general',
  'diary',
  'training',
  'equipment',
  'wellbeing',
  'privacy',
  'storage',
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

export interface ActionContext {
  readonly navigate: (to: string) => void | Promise<void>;
}

export interface TodayCardContribution {
  readonly id: string;
  readonly title: string;
  /** Below 20 is the notice tier, always shown first and never reordered by the user. */
  readonly order: number;
  readonly Component: ComponentType;
  /** Fetches the card's chunk before Today first renders, so the card needs no fallback. Never rejects. */
  readonly preload?: () => Promise<void>;
  /**
   * The card calls `useTodayCardReady` (`@/lib/quietLazy`) once its first reads are done. Today waits for it when it
   * stands above "Today's workout", so that nothing moves that card once it is shown.
   */
  readonly awaitsData?: boolean;
}

export interface QuickActionIconProps {
  readonly className?: string;
  readonly 'aria-hidden'?: boolean | 'true' | 'false';
}

export interface QuickActionContribution {
  readonly id: string;
  readonly label: string;
  /**
   * Optional hook returning the label to show now, for an action whose wording follows live state ("Start workout"
   * becomes "Resume workout" while one is active). Called once per render of the action's button; `label` is the
   * fallback and the label everywhere the hook is not called (the command palette).
   */
  readonly useLabel?: () => string;
  readonly icon: ComponentType<QuickActionIconProps>;
  readonly order?: number;
  readonly to?: string;
  readonly run?: (ctx: ActionContext) => void | Promise<void>;
  /** Optional single-key global shortcut (e.g. `'q'`, `'w'`). Counts as a global command. */
  readonly shortcut?: string;
  readonly variant?: 'primary' | 'secondary';
}

export interface SettingsSectionContribution {
  readonly id: SettingsSectionId;
  readonly title: string;
  readonly description?: string;
  readonly Component: ComponentType;
}

export interface ShellSlotContribution {
  readonly id: string;
  readonly area: 'floating' | 'banner';
  readonly order?: number;
  readonly Component: ComponentType;
}

export type CommandScope = 'global' | `/${string}`;

export interface CommandContribution {
  readonly id: string;
  /** Absent: palette only, no shortcut. */
  readonly keys?: string;
  readonly label: string;
  readonly scope: CommandScope;
  readonly run: (ctx: ActionContext) => void | Promise<void>;
}

export type KeyedCommandContribution = CommandContribution & { readonly keys: string };

export type MoreLinkGroup = 'tracking' | 'account' | 'app';

/**
 * Optional More-hub entry or dynamic subtitle override contributed by a feature.
 * Proposed additive extension to ARCHITECTURE §3.4 so `/more` stays decoupled from feature tables.
 */
export interface MoreLinkContribution {
  readonly id: string;
  readonly group: MoreLinkGroup;
  readonly title: string;
  readonly to: string;
  readonly order: number;
  readonly useSubtitle?: () => string | null;
}

/**
 * Optional hook for determining the landing redirect from `/` (e.g. B7 returns `'/welcome'`
 * for a first-run user before onboarding completes, or `null` to fall through to `'/today'`).
 */
export type InitialRouteRedirect = () => string | null;

/**
 * Synchronous React hook returning a polite deferral reason when an app update must wait
 * (e.g. `'Update installs after your workout'`), or `null` when restarting is safe.
 */
export type UpdateDeferralHook = () => string | null;

/**
 * Lazy loader for an {@link UpdateDeferralHook}, invoked only while a service-worker update
 * is waiting so feature/DB chunks stay out of the initial route bundle (`msg_9f62dcab0060`).
 */
export type UpdateDeferralLoader = () => Promise<UpdateDeferralHook>;

/**
 * Declarative extension point exported as `contributions` from every `features/<area>/index.ts`.
 * Features import only types from this file (`import type { FeatureContributions } from '@/app/contributions'`).
 */
export interface FeatureContributions {
  readonly routes?: (parent: AnyRoute) => readonly AnyRoute[];
  readonly todayCards?: readonly TodayCardContribution[];
  readonly quickActions?: readonly QuickActionContribution[];
  readonly settingsSections?: readonly SettingsSectionContribution[];
  readonly shellSlots?: readonly ShellSlotContribution[];
  readonly commands?: readonly CommandContribution[];
  readonly moreLinks?: readonly MoreLinkContribution[];
  readonly initialRouteRedirect?: InitialRouteRedirect;
  readonly useUpdateDeferral?: UpdateDeferralHook;
  readonly loadUpdateDeferral?: UpdateDeferralLoader;
}
