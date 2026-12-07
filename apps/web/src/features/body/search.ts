/**
 * `/body` and `/body/photos` search params, as plain parsers. This file is in the initial route (the route table
 * imports it), so it takes no value imports from `@castiron/core/schema`, `zod` or `@/db`. Every parser never throws
 * and drops an unknown or malformed value, so a hand-edited link still opens the page.
 */

/** The sheets `/body` can open from a link (`/body?sheet=weight`, used by the Today card and quick action). */
export const BODY_SHEETS = ['weight', 'measure'] as const;
export type BodySheet = (typeof BODY_SHEETS)[number];

/** The weight chart's ranges. `30d` is the default and is left out of the URL. */
export const RANGES = ['30d', '90d', '1y', 'all'] as const;
export type Range = (typeof RANGES)[number];
export const DEFAULT_RANGE: Range = '30d';

/** The photo poses a link can filter by (the same four as the stored `pose`). */
export const PHOTO_POSES = ['front', 'side', 'back', 'other'] as const;
export type PhotoPoseParam = (typeof PHOTO_POSES)[number];

export interface BodySearch {
  readonly sheet?: BodySheet;
  readonly range?: Range;
}

export interface PhotosSearch {
  readonly pose?: PhotoPoseParam;
  readonly compare?: true;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/** `/body` search params: an unknown `sheet` or `range` is dropped rather than failing the route. */
export function validateBodySearch(search: Record<string, unknown>): BodySearch {
  const sheet = oneOf(BODY_SHEETS, search['sheet']);
  const range = oneOf(RANGES, search['range']);
  return { ...(sheet ? { sheet } : {}), ...(range ? { range } : {}) };
}

/** `/body/photos` search params: a pose filter and whether Compare is open. Anything else is dropped. */
export function validatePhotosSearch(search: Record<string, unknown>): PhotosSearch {
  const pose = oneOf(PHOTO_POSES, search['pose']);
  const raw = search['compare'];
  const compare = raw === true || raw === 'true';
  return { ...(pose ? { pose } : {}), ...(compare ? { compare: true as const } : {}) };
}

/** `/body` with the range kept (the default range is not written). */
export function bodyHref(range: Range): string {
  return range === DEFAULT_RANGE ? '/body' : `/body?range=${range}`;
}

/** `/body/photos` with the pose filter and Compare state kept. */
export function photosHref(state: {
  readonly pose?: PhotoPoseParam;
  readonly compare?: boolean;
}): string {
  const params: string[] = [];
  if (state.pose) params.push(`pose=${state.pose}`);
  if (state.compare) params.push('compare=true');
  return params.length > 0 ? `/body/photos?${params.join('&')}` : '/body/photos';
}
