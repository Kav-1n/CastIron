/**
 * `/food` keyboard commands (B5a spec §13, U1 command scopes). The shell needs their names and keys up front, so this
 * file is in the initial bundle; what each command does lives in `commandChannel.ts`, loaded when one runs.
 */
import type { ActionContext, CommandContribution } from '@/app/contributions';

const COMMANDS = [
  { id: 'nutrition.previousDay', keys: '[', label: 'Previous day' },
  { id: 'nutrition.nextDay', keys: ']', label: 'Next day' },
  { id: 'nutrition.today', keys: 't', label: 'Go to today' },
  { id: 'nutrition.toggleMode', keys: 'm', label: 'Switch between sections and timeline' },
  { id: 'nutrition.copyYesterday', keys: 'c', label: 'Copy the previous day into this day' },
  { id: 'nutrition.micros', keys: 'u', label: 'Show micronutrients' },
  { id: 'nutrition.focusSearch', keys: 'n', label: 'Search foods to add' },
] as const;

export type NutritionCommandId = (typeof COMMANDS)[number]['id'];

async function run(id: NutritionCommandId, ctx: ActionContext): Promise<void> {
  const { runNutritionCommand } = await import('./commandChannel');
  await runNutritionCommand(id, ctx);
}

export const nutritionCommands: readonly CommandContribution[] = COMMANDS.map(
  (command): CommandContribution => ({
    ...command,
    scope: '/food',
    run: (ctx) => run(command.id, ctx),
  }),
);
