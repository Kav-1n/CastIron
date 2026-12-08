/** User-facing strings for the Today hub and Customize Today sheet (`UI-refresh` A4). */
export const TODAY_COPY = {
  customizeButton: 'Customize',
  quickActionsLabel: 'Quick actions',
  railHeading: 'Body and progress',
  emptyHiddenTitle: 'All Today cards are hidden',
  emptyHiddenDescription:
    'Show one or more cards to see your daily training and nutrition summary here.',
  emptyHiddenAction: 'Customize Today',
  emptyReadyTitle: 'Your daily hub is ready',
  emptyReadyDescription:
    'Your nutrition totals, scheduled workout, body weight trend, and weekly check-ins will appear here as you log locally on this device.',
  customizeSheetTitle: 'Customize Today',
  customizeSheetDescription: 'Choose which cards appear on this device and set their order.',
  customizeReset: 'Reset default',
  customizeDone: 'Done',
  customizeEmpty: 'No summary cards are available to customize yet.',
  customizeNoticeDescription: 'Appears at the top when needed',
  moveCardUp: (title: string) => `Move ${title} up`,
  moveCardDown: (title: string) => `Move ${title} down`,
} as const;
