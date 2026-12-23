import {
  isTodayNoticeCard,
  preloadTodaySyncBadge,
  readTodayCardsPreference,
  resolveTodayCards,
} from '@/features/today';
import { DESKTOP_MEDIA_QUERY } from '@/lib/useIsDesktop';
import { appRegistry, type AppRegistry } from './registry';

/**
 * Starts fetching the chunks of the Today page about to render (PERF-START), skipping cards the user has hidden.
 * Without `noticeHints`: the cards below the notices and the phone header's sync badge. With them: the predicted
 * notice cards, since a notice without a hint renders nothing. Nothing waits for it and nothing here rejects; a chunk
 * that is not ready when its card mounts loads behind the card's own fallback as before.
 *
 * Does nothing unless a service worker already controls the page. WebKit holds `load` for a pending import and the
 * worker registers after `load`, so on a first visit a card chunk that never answers would leave the app with no
 * offline copy.
 */
export function preloadToday(
  noticeHints?: ReadonlySet<string>,
  registry: AppRegistry = appRegistry,
): void {
  if (!('serviceWorker' in navigator) || navigator.serviceWorker.controller === null) return;
  for (const { card, hidden } of resolveTodayCards(
    registry.todayCards,
    readTodayCardsPreference(),
  )) {
    if (hidden) continue;
    const wanted = noticeHints ? noticeHints.has(card.id) : !isTodayNoticeCard(card);
    if (wanted) void card.preload?.();
  }
  if (!noticeHints && !window.matchMedia(DESKTOP_MEDIA_QUERY).matches) void preloadTodaySyncBadge();
}
