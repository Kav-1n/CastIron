/**
 * The palette commands of the weekly check-in. `keys` is omitted on all three (palette-only commands, U1f). The two
 * scoped commands call the open page's handlers; with the page closed they do nothing.
 */
import type { CommandContribution } from '@/app/contributions';
import { announcePolite } from '@/ui/Toast';
import { getCheckInHandlers } from './handlers';

export const checkinCommands: readonly CommandContribution[] = [
  {
    id: 'checkin.open',
    label: 'Weekly check-in',
    scope: 'global',
    run: ({ navigate }) => navigate('/check-in'),
  },
  {
    id: 'checkin.accept',
    label: 'Accept check-in',
    scope: '/check-in',
    run: () => {
      const handlers = getCheckInHandlers();
      if (handlers === null) announcePolite('Open your weekly check-in first.');
      else handlers.accept();
    },
  },
  {
    id: 'checkin.keepCurrent',
    label: 'Keep current targets',
    scope: '/check-in',
    run: () => {
      const handlers = getCheckInHandlers();
      if (handlers === null) announcePolite('Open your weekly check-in first.');
      else handlers.keepCurrent();
    },
  },
];
