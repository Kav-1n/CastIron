/** The device locale used for number and date formatting and for reading typed numbers. */
export function deviceLocale(): string {
  if (typeof navigator === 'undefined') return 'en-US';
  const first = navigator.languages[0];
  return first && first.length > 0 ? first : navigator.language || 'en-US';
}
