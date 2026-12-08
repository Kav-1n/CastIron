/** User-facing strings for the Customize Today sheet (kept separate from eager TodayPage copy). */
export const CUSTOMIZE_TODAY_COPY = {
  title: 'Customize Today',
  description: 'Choose which cards appear on this device and set their order.',
  reset: 'Reset default',
  done: 'Done',
  empty: 'No summary cards are available to customize yet.',
  noticeDescription: 'Appears at the top when needed',
  moveUp: (title: string) => `Move ${title} up`,
  moveDown: (title: string) => `Move ${title} down`,
} as const;
