/**
 * Lightweight command event bus for `/train`-scoped keyboard commands (B6a deliverable 17):
 * `a` (add exercise), `r` (skip rest), `p` (plates for focused exercise), `Mod+Enter` (complete focused set).
 *
 * Kept dependency-free so `features/training/index.ts` can reference it with negligible initial-bundle cost.
 */

export type TrainingCommandAction = 'add-exercise' | 'skip-rest' | 'open-plates' | 'complete-set';

type Listener = (action: TrainingCommandAction) => void;

const listeners = new Set<Listener>();

export function dispatchTrainingCommand(action: TrainingCommandAction): void {
  for (const listener of listeners) {
    listener(action);
  }
}

export function subscribeTrainingCommands(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
