/**
 * What an Open Food Facts result adds when Add food's list or serving picker handles it (B5b-1 deliverable 6): the
 * `checkLabel` flag stored on the logged entry, and the banner (check-the-label warning, ODbL line) over the picker.
 * Type-only, so Add food can import it without loading the lookup code.
 */
import type { ReactNode } from 'react';

export interface OffPickExtra {
  /** Logged entries carry `flags.checkLabel`. */
  readonly flags?: { readonly checkLabel: true };
  /** Shown above the serving picker's fields. */
  readonly banner?: ReactNode;
}
