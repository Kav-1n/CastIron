/**
 * Every user-visible string of the barcode scanner and the Open Food Facts lookups (B5b-1). The wording follows
 * `screens/food.md` Route 4 and `content.md` (calm, no alarm words, no "good/bad"). The list is repeated in
 * `docs/notes/B5b-1.md` under "Copy for content.md".
 */

export const SCAN_TITLE = 'Scan barcode';
export const SCAN_CLOSE_LABEL = 'Close';
export const SCAN_STATUS_POINT = 'Point camera at a barcode';
export const SCAN_STATUS_STARTING = 'Starting camera…';
export const SCAN_STATUS_LOOKING = 'Looking up barcode…';
export const SCAN_HINT_DISTANCE = 'Hold 15–20 cm away';
export const SCAN_TORCH_LABEL = 'Toggle flashlight';
export const SCAN_SWITCH_CAMERA_LABEL = 'Switch camera';
export const SCAN_CAMERA_SELECT_LABEL = 'Camera';
export const SCAN_RESUME_CAMERA = 'Resume camera';
export const SCAN_RESUME_TEXT = 'The camera paused while Castiron was in the background.';
export const SCAN_MANUAL_BUTTON = 'Enter barcode manually';
export const SCAN_MANUAL_LABEL = 'Barcode number';
export const SCAN_MANUAL_SUBMIT = 'Look up';
export const SCAN_MANUAL_DESCRIPTION = 'The digits under the bars: 8, 12, 13 or 14 of them.';
export const SCAN_CAMERA_OFF_TEXT =
  'Camera access is off. Enable camera access in Safari/browser settings, or enter the barcode below.';
export const SCAN_UNAVAILABLE_TITLE = 'Scanner unavailable';
export const SCAN_UNAVAILABLE_TEXT =
  "The barcode reader couldn't start on this device. You can still enter the barcode below.";
export const SCAN_BAD_DIGITS_TEXT =
  "That barcode's digits don't match — check the number and try again.";
export const SCAN_EMPTY_TEXT = 'Enter the digits printed under the barcode.';
export const SCAN_LENGTH_TEXT =
  'A barcode has 8, 11, 12, 13 or 14 digits. Check the number and try again.';
export const SCAN_AGAIN = 'Scan again';
export const SCAN_NOT_FOUND_ACTION = 'Create custom food';
export const SCAN_SEARCH_FOODS = 'Search foods';
export const SCAN_BACK_TO_FORM = 'Back to form';

export const STORE_CODE_TITLE = 'Store barcode';
export const STORE_CODE_TEXT =
  "Store barcode — in-store deli, bakery and produce codes aren't shared across databases. Create a custom food for this item, or search by name.";
export const NOT_PRODUCT_TITLE = 'Not a food barcode';
export const NOT_PRODUCT_TEXT =
  "That's a coupon or receipt code, not a food barcode. Scan the barcode on the package, or search by name.";

export const LOOKUP_UNAVAILABLE_TITLE = 'Lookup unavailable';
export const LOOKUP_UNAVAILABLE_TEXT =
  "Couldn't look that up on this device. Create a custom food or try again.";

export const OFFLINE_TITLE = "You're offline";
export const OFFLINE_TEXT =
  "Couldn't check remote databases while offline. Create a custom food instead?";
export const OFF_FAILED_TITLE = "Couldn't reach Open Food Facts";
export const OFF_FAILED_TEXT = 'Try again in a moment or create a custom food.';
export const OFF_TRY_AGAIN = 'Try again';
export const OFF_WAITING_TEXT = 'Searching again in a moment';
export const OFF_DENIED_TEXT = 'Open Food Facts lookups are off in your privacy settings.';
export const OFF_PRIVACY_LINK = 'Privacy settings';

export const CONSENT_TITLE = 'Look up on Open Food Facts?';
export const CONSENT_ONCE = 'Look up once';
export const CONSENT_ALWAYS = 'Always allow';
export const CONSENT_CREATE = 'Create custom food';
export const OFF_SETTING_FAILED_MESSAGE = "Couldn't save that setting. Try again.";
export const CONSENT_SEARCH_NOTE =
  'Castiron can search Open Food Facts for that name — this sends your search words and your IP address to openfoodfacts.org.';

export const DISCONTINUED_TEXT = 'Discontinued product — check the package label';
export const CHECK_LABEL_TEXT = "Check the label — calories and macros don't quite match";
export const CHECK_LABEL_FIX = 'Fix → save as my food';
export const ODBL_LINE =
  'Product data from Open Food Facts, available under the Open Database License (ODbL)';

export const OFF_SEARCH_LOADING = 'Searching Open Food Facts…';
export const OFF_SEARCH_OFFLINE = 'Offline — connect to search Open Food Facts';
export const OFF_SEARCH_UNAVAILABLE_TEXT =
  "Open Food Facts search couldn't load. Your own foods are still listed above; try again in a moment.";
export const OFF_SEARCH_NONE = 'Open Food Facts has no matches for that name';
export const OFF_RESULTS_LABEL = 'Open Food Facts results';
export const SCAN_TRIGGER = 'Scan';
export const SCAN_TRIGGER_LABEL = 'Scan a barcode';
export { SCAN_QUICK_ACTION } from './eagerCopy';

export function consentBody(gtin14: string): string {
  return `Barcode ${gtin14} wasn't found in your local foods or the bundled USDA database. Castiron can check Open Food Facts—this sends the barcode and your IP address to openfoodfacts.org.`;
}

export function notFoundTitle(gtin14: string): string {
  return `Barcode ${gtin14} wasn't found`;
}

export function foundAnnouncement(name: string, brand: string | null): string {
  return brand ? `Found ${name}, ${brand}` : `Found ${name}`;
}

export function offSearchButton(query: string): string {
  return `Search Open Food Facts for '${query}'`;
}

export function offMatchesText(count: number): string {
  return `${String(count)} Open Food Facts ${count === 1 ? 'match' : 'matches'}`;
}
