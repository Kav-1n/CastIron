/**
 * Public text-input parsing and form-entry helpers (`@castiron/core/text`).
 *
 * Called by `apps/web` features (B5–B8) for locale-aware decimal inputs, NU-4 Quick Add form
 * validation, and FD-8 natural-text multi-add line splitting, and by the server and the account
 * UI (B3, B8) for username normalization. Catalog search normalization lives separately in
 * `text/normalize.ts` (owned by B2); free-text macro grammars and non-Latin digits are
 * deliberately unsupported here.
 */
export * from './username.ts';
export * from './quick-add.ts';
export * from './decimal.ts';
export * from './food-lines.ts';
export {
  ASK_AI_PROMPT,
  ASK_AI_PROMPT_VERSION,
  ASK_AI_REPLY_MAX,
  extractAssistantFoodLines,
} from './assistant-reply.ts';
export type {
  AssistantFoodItem,
  AssistantFoodLine,
  AssistantReplyResult,
  AssistantSkippedLine,
  AssistantSkipReason,
} from './assistant-reply.ts';
export * from './normalize.ts';
