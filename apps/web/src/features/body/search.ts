import { z } from '@castiron/core/schema';

/** The sheets `/body` can open from a link (`/body?sheet=weight`, used by the Today card and quick action). */
export const BODY_SHEETS = ['weight', 'measure'] as const;
export type BodySheet = (typeof BODY_SHEETS)[number];

/** `/body` search params. An unknown `sheet` value is dropped rather than failing the route. */
export const bodySearchSchema = z.object({
  sheet: z.enum(BODY_SHEETS).optional().catch(undefined),
});
export type BodySearch = z.infer<typeof bodySearchSchema>;

/** Route `validateSearch`: never throws, so a hand-edited URL still opens the page. */
export function validateBodySearch(search: Record<string, unknown>): BodySearch {
  const parsed = bodySearchSchema.safeParse(search);
  return parsed.success ? parsed.data : {};
}
