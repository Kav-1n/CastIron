/**
 * Command-palette commands of the food library (B5b-2). Palette-only: no keys, so they never compete with the `/food`
 * shortcuts. Eager and tiny; `navigate` is the shell's own.
 */
import type { CommandContribution } from '@/app/contributions';

const COMMANDS = [
  { id: 'nutrition.library.foods', label: 'Open custom foods', to: '/food/library/foods' },
  { id: 'nutrition.library.recipes', label: 'Open recipes', to: '/food/library/recipes' },
  { id: 'nutrition.library.meals', label: 'Open saved meals', to: '/food/library/meals' },
  { id: 'nutrition.library.newFood', label: 'New custom food', to: '/food/library/foods/new' },
  { id: 'nutrition.library.newRecipe', label: 'New recipe', to: '/food/library/recipes/new' },
  { id: 'nutrition.library.newMeal', label: 'New saved meal', to: '/food/library/meals/new' },
] as const;

export const libraryCommands: readonly CommandContribution[] = COMMANDS.map(
  (command): CommandContribution => ({
    id: command.id,
    label: command.label,
    scope: 'global',
    run: (ctx) => ctx.navigate(command.to),
  }),
);
