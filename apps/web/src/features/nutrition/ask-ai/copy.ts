/**
 * Every visible string, accessible name and announcement of Ask your AI (`docs/design/content.md` §5.2–§5.7, word for
 * word). The prompt itself is not here: it lives in core (`ASK_AI_PROMPT`). `{n}` goes through `formatNumber`; the
 * section and day are inserted as plain text.
 */
import type { AssistantReplyResult } from '@castiron/core/text';
import { formatNumber } from '@/lib/format';
import type { AddTab } from '../routes';

/** §5.2 Entry and page. */
export const ASK_AI_BUTTON_TEXT = 'Ask AI';
export const ASK_AI_BUTTON_NAME = 'Ask AI about a meal photo';
export const PAGE_HEADING = 'Ask your AI';
export const PAGE_INTRO = 'Get a food list from ChatGPT, Claude or Gemini, then check it here.';
export const RATHER_TYPE_IT = 'Rather type it?';
export const DESCRIBE_INSTEAD = 'Describe instead';
export const BACK_LABEL = 'Back to Quick add';

const BACK_LABEL_BY_TAB: Readonly<Record<AddTab, string>> = {
  search: 'Back to Search',
  recent: 'Back to Recent',
  frequent: 'Back to Frequent',
  mine: 'Back to Mine',
  quick: BACK_LABEL,
};

/** Accessible name of Ask your AI's back button, matching the Add Food tab it returns to. */
export function backLabelForTab(tab: AddTab): string {
  return BACK_LABEL_BY_TAB[tab];
}

export function stepPrefix(index: number, total: number): string {
  return `Step ${formatNumber(index)} of ${formatNumber(total)}: `;
}

export function sectionLine(section: string, day: string): string {
  return `${section} · ${day}`;
}

/** §5.3 Privacy notice. */
export const NOTICE_TITLE = 'Before you send a photo';
export const NOTICE_PARAGRAPHS: readonly string[] = [
  "Your photo goes to the AI app you choose, under that app's privacy terms.",
  'Castiron removes location and camera details first, and never uploads or keeps your photo.',
  "Calories and nutrients come from Castiron's food database, not from the AI.",
];
export const NOTICE_CONTINUE = 'Continue';
export const NOTICE_NOT_NOW = 'Not now';

/** §5.4 Photo step. */
export const PHOTO_HEADING = 'Photo';
export const PHOTO_CHOOSE = 'Choose photo';
export const PHOTO_PREPARING = 'Preparing photo…';
export const PHOTO_READY = 'Photo ready. Location data removed.';
export const PHOTO_ALT = 'Your meal photo';
export const PHOTO_CHANGE = 'Change photo';
export const PHOTO_REMOVE = 'Remove';
export const PHOTO_REMOVED = 'Photo removed.';
export const PHOTO_CANT_OPEN =
  "Castiron couldn't open this photo. Choose a JPEG or PNG, or describe the meal instead.";
export const PHOTO_CHOOSE_ANOTHER = 'Choose another';

/** §5.5 Ask step. */
export const ASK_HEADING = 'Ask your AI';
export const ASK_COPY_PHOTO_HEADING = 'Copy the photo';
export const ASK_COPY_PROMPT_HEADING = 'Copy the prompt';
export const ASK_SHARE_BUTTON = 'Copy prompt & share photo';
export const ASK_COPY_PROMPT = 'Copy prompt';
export const ASK_SAVE_PHOTO = 'Save photo';
export const ASK_COPY_PHOTO = 'Copy photo';
export const ASK_SHARE_PHOTO = 'Share photo';
export const ASK_SHARE_HINT =
  "Pick ChatGPT, Claude or Gemini, then paste the prompt there. If your AI app isn't listed, tap Save Image, then attach the photo in the app.";
export const ASK_BASIC_HINT =
  'Save the photo and attach it to a new chat in your AI app. Then copy the prompt and paste it there.';
export const ASK_OPEN = 'Open:';
export const ASK_PASTE_PHOTO_INTO = 'Paste it into a new chat:';
export const ASK_PASTE_PROMPT_WITH = 'Paste it with the photo, then send.';
export const ASK_SEE_PROMPT = 'See the prompt';
export const ASK_CHOOSE_FIRST = 'Choose a photo first.';
export const ASK_LINK_SUFFIX = ', opens in a new tab';
export const PROMPT_COPIED = 'Prompt copied.';
export const PHOTO_COPIED = 'Photo copied.';
export const PROMPT_COPY_FAILED =
  "Couldn't copy the prompt. Try again, or copy it from See the prompt.";
export const PHOTO_COPY_FAILED =
  "Couldn't copy the photo. Save it instead, then attach it in the chat.";
export const SHARE_FAILED =
  "Couldn't open the share sheet. Save the photo instead, then attach it in your AI app.";
export const SAVED_PHOTO_NAME = 'castiron-meal.jpg';

export interface AssistantLink {
  readonly name: string;
  /** Exactly the site, with no path, query or fragment: nothing about the meal travels in the link. */
  readonly href: string;
}

export const ASSISTANT_LINKS: readonly AssistantLink[] = [
  { name: 'ChatGPT', href: 'https://chatgpt.com' },
  { name: 'Claude', href: 'https://claude.ai' },
  { name: 'Gemini', href: 'https://gemini.google.com' },
];

/** §5.6 Paste step. */
export const PASTE_HEADING = 'Paste the answer';
export const PASTE_LABEL = "Your AI's answer";
export const PASTE_HELP = 'Paste the whole answer or just the list.';
export const PASTE_BUTTON = 'Paste';
export const FIND_FOODS = 'Find foods';
export const PASTE_BLOCKED_TOUCH = 'Touch and hold in the box, then tap Paste.';
export const PASTE_BLOCKED = 'Click in the box and press Ctrl+V (⌘V on a Mac).';
export const CLIPBOARD_EMPTY = 'Your clipboard is empty. Copy the answer in your AI app first.';

export type AnswerProblem = Extract<AssistantReplyResult, { ok: false }>['error'];

export const ANSWER_PROBLEMS: Readonly<Record<AnswerProblem, string>> = {
  empty: "There's no answer to read yet. Paste your AI's answer into the box.",
  tooLong: 'That answer is over 10,000 characters. Copy just the food list and paste it again.',
  noFoods:
    'No foods with grams or ml found in this answer. Ask your AI to answer in the format from the prompt, or describe the meal instead.',
  tooManyItems: 'That answer lists more than 50 foods. Paste up to 50 at a time.',
};

/** §5.7 Review. */
export function reviewHeading(count: number): string {
  return `Check the foods (${formatNumber(count)})`;
}
export const ESTIMATE_NOTE =
  'AI photo estimates are often off by about a third. Check the grams before you add them.';
export const ESTIMATE_CHIP = 'AI estimate';
export const GROUP_LABEL = 'AI estimate';
export const SKIPPED_SHOW = 'Show skipped lines';
export const SKIPPED_HIDE = 'Hide skipped lines';
export const SKIPPED_LIST_LABEL = 'Skipped lines';
export const SKIP_REASON_NO_AMOUNT = 'No grams or ml';
export const SKIP_REASON_UNREADABLE = "Couldn't read this line";

export function skippedSummary(count: number): string {
  return count === 1 ? 'Skipped 1 line.' : `Skipped ${formatNumber(count)} lines.`;
}

export function addAllLabel(count: number): string {
  return `Add all (${formatNumber(count)})`;
}

/**
 * Not in `content.md` (listed in the note under "Copy for content.md"): the left-out note repeats B5a's Multi-Add
 * wording, and the other two cover the search worker being busy or unavailable.
 */
export const LEFT_OUT_NOTE = 'Lines that need a fix are left out until they match a food.';
export const MATCHING_FOODS = 'Matching foods…';
export const MATCH_FAILED = "Couldn't match these foods. Choose Find foods to try again.";

/** Polite announcement when matching finishes: every line matched, or some need a fix. */
export function reviewReadyAnnouncement(ready: number, total: number): string {
  const problems = total - ready;
  const foods = total === 1 ? 'food' : 'foods';
  return problems === 0
    ? `${formatNumber(total)} ${foods} ready to add`
    : `${formatNumber(ready)} of ${formatNumber(total)} ${foods} ready. ${formatNumber(problems)} ${problems === 1 ? 'needs' : 'need'} a fix.`;
}
