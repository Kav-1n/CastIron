/**
 * Zod schemas for the two Open Food Facts responses (B5b-1). Loaded only with the lookup code, never with the first
 * screen. Open Food Facts is crowd-sourced, so every field is optional and a hit that doesn't parse is skipped.
 */
import { z } from '@castiron/core/schema';

const Scalar = z.union([z.string(), z.number()]);

/** A product as `fields=code,product_name,brands,nutriments,serving_size,serving_quantity,nutrition_data_per` returns it. */
export const OffProduct = z.object({
  code: Scalar.nullish(),
  product_name: z.string().nullish(),
  /** A comma-separated string on the product API, an array of taxonomy tags (`["xx:Nordic"]`) on the search API. */
  brands: z.union([z.string(), z.array(z.string())]).nullish(),
  nutriments: z.record(z.string(), z.unknown()).nullish(),
  serving_size: Scalar.nullish(),
  serving_quantity: Scalar.nullish(),
  nutrition_data_per: z.string().nullish(),
});
export type OffProduct = z.infer<typeof OffProduct>;

/** `GET /api/v2/product/<code>.json`: `status` is 1 for a found product, 0 (with HTTP 404) for none. */
export const OffProductResponse = z.object({
  code: Scalar.nullish(),
  status: z.number().nullish(),
  product: OffProduct.nullish(),
});

/** `GET search.openfoodfacts.org/search`: hits are parsed one by one so a bad hit never hides the others. */
export const OffSearchResponse = z.object({
  hits: z.array(z.unknown()),
  count: z.number().nullish(),
});
