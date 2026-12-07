/**
 * Eating-disorder support resources shown by the low-intake card (WB-5).
 *
 * Verify before release (KNOWN_ISSUES K6). Retrieved 2026-12-06 from each organisation's own website; the addresses
 * are the organisations' home pages only. No phone numbers are listed on purpose: a number that is out of date can
 * hurt, and each site shows its current helpline. Re-check every entry (and add regions) before a public release.
 */
export interface SupportResource {
  readonly id: string;
  readonly name: string;
  /** Who it serves, in plain words. */
  readonly region: string;
  readonly url: string;
}

export const SUPPORT_RESOURCES_RETRIEVED = '2026-12-06';

export const SUPPORT_RESOURCES: readonly SupportResource[] = [
  { id: 'anad', name: 'ANAD', region: 'United States', url: 'https://anad.org/' },
  {
    id: 'beat',
    name: 'Beat',
    region: 'United Kingdom',
    url: 'https://www.beateatingdisorders.org.uk/',
  },
  {
    id: 'butterfly',
    name: 'Butterfly Foundation',
    region: 'Australia',
    url: 'https://butterfly.org.au/',
  },
  { id: 'nedic', name: 'NEDIC', region: 'Canada', url: 'https://nedic.ca/' },
];
