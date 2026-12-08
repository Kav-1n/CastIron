/**
 * Graphite Grid class recipes for the training screens (UI-refresh Part B, B5).
 *
 * One place for the look the spec describes ("The look, concretely"), so every training page draws
 * its section labels, cards, banded headers and list rows the same way. Values are the UI-theme
 * tokens; the caps size and tracking are literal until Part A adds `--text-2xs` and
 * `--tracking-caps`. B8 swaps them in two places: `CAPS_TYPE` here and the `.set-row__caps`
 * `font-size` and `letter-spacing` of `.set-list-header` in `logger/setRow.css` (plain CSS, so
 * it cannot import this file).
 */

/**
 * Caps type without a colour: 0.6875rem, 700, uppercase, 0.06em tracking. Use it when the colour
 * is not the tertiary one (the accent "Active" badge); everything else uses `CAPS_LABEL`.
 */
export const CAPS_TYPE = 'm-0 text-[0.6875rem] font-bold uppercase leading-tight tracking-[0.06em]';

/** Section and KPI labels: `CAPS_TYPE` in tertiary text. */
export const CAPS_LABEL = `${CAPS_TYPE} text-fg-tertiary`;

/** Page title: 700 with tight tracking. */
export const PAGE_TITLE =
  'm-0 text-[length:var(--text-xl)] font-bold tracking-tight text-fg lg:text-[length:var(--text-2xl)]';

/** A raised card: 1 px subtle border, `--radius-md`, no shadow beyond a hairline. */
export const CARD = 'rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised';

/** A banded card header: sunken, hairline under it, 10×12 px padding. */
export const BAND =
  'flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-subtle bg-surface-sunken px-3 py-2.5';

/**
 * Hover and pressed surfaces shared by tiles and list rows. Focus is the app-wide ring in
 * `app/styles.css`; colour transitions only run when motion is allowed.
 */
export const INTERACTIVE =
  'motion-safe:transition-colors hover:bg-surface-interactive-hover active:bg-surface-interactive-pressed';

/** A list row: at least 52 px, 12 px inline padding. */
export const ROW = 'flex min-h-[52px] items-center gap-3 px-3 py-2';

/** Hairline-divided list without bullets. */
export const ROW_LIST = 'm-0 flex list-none flex-col divide-y divide-line-subtle p-0';

/** Secondary line under a row title. */
export const ROW_META = 'm-0 text-[length:var(--text-sm)] text-fg-muted tabular-nums';

/** A small graphite tag (equipment, reason): caps, `--radius-sm`, hairline border, sunken. */
export const CHIP = `inline-flex items-center rounded-[var(--radius-sm)] border border-line-subtle bg-surface-sunken px-1.5 py-0.5 ${CAPS_TYPE} text-fg-muted`;

/**
 * The visible label of an icon-only `IconButton`, drawn by React Aria's `Tooltip`: it opens on
 * hover and keyboard focus and closes on Escape. Forced colours get a CanvasText border, because
 * the filled background is dropped there.
 */
export const TIP =
  'z-[var(--z-tooltip)] whitespace-nowrap rounded-[var(--radius-sm)] bg-fg px-2 py-1 text-[length:var(--text-xs)] font-semibold text-surface-raised forced-colors:border forced-colors:border-[CanvasText]';
