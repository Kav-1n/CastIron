import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { spliceExif } from './jpeg';

/** A 3000 × 2000 canvas, left half red and right half blue, exported as a JPEG with a fixture EXIF (Orientation 6). */
export async function buildMealPhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3000;
    canvas.height = 2000;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('no 2d context');
    context.fillStyle = '#ff0000';
    context.fillRect(0, 0, 1500, 2000);
    context.fillStyle = '#0000ff';
    context.fillRect(1500, 0, 1500, 2000);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1] ?? '';
  });
  if (base64 === '') throw new Error('the page produced no JPEG');
  return spliceExif(Buffer.from(base64, 'base64'));
}

/** The photo as the test hands it to the file chooser: `meal.jpg`, `image/jpeg`, with the fixture EXIF. */
export const MEAL_NAME = 'meal.jpg';

export interface PhotoFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

export function mealFile(buffer: Buffer): PhotoFile {
  return { name: MEAL_NAME, mimeType: 'image/jpeg', buffer };
}

/** Random bytes under an HEIC name and type: the browser can't decode them, on any engine. */
export function heicFile(): PhotoFile {
  const buffer = Buffer.alloc(2048);
  for (let index = 0; index < buffer.length; index += 1) buffer[index] = (index * 131 + 17) % 251;
  return { name: 'meal.heic', mimeType: 'image/heic', buffer };
}

export interface Inspected {
  name: string;
  type: string;
  bytes: Buffer;
  width: number;
  height: number;
  /** RGB at the middle of the top and bottom edge bands. */
  top: [number, number, number];
  bottom: [number, number, number];
}

/**
 * Decodes the `index`th file `share` was given (`from: 'share'`) or the `index`th image `clipboard.write` was given
 * (`from: 'write'`) in the page, and returns its bytes with the decoded size and two pixels.
 */
export async function inspectImage(
  page: Page,
  from: 'share' | 'write',
  index = 0,
): Promise<Inspected> {
  const result = await page.evaluate(
    async ({ source, at }) => {
      const blob = source === 'share' ? window.__askAiFiles?.[at] : window.__askAiBlobs?.[at];
      if (blob === undefined) throw new Error(`no ${source} image at ${String(at)}`);
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no 2d context');
      context.drawImage(bitmap, 0, 0);
      const pixel = (y: number): [number, number, number] => {
        const data = context.getImageData(Math.floor(bitmap.width / 2), y, 1, 1).data;
        return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
      };
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          resolve(typeof reader.result === 'string' ? reader.result : '');
        };
        reader.onerror = () => {
          reject(new Error('read failed'));
        };
        reader.readAsDataURL(blob);
      });
      return {
        name: blob instanceof File ? blob.name : '',
        type: blob.type,
        base64: dataUrl.split(',')[1] ?? '',
        width: bitmap.width,
        height: bitmap.height,
        top: pixel(Math.floor(bitmap.height / 8)),
        bottom: pixel(Math.floor((bitmap.height * 7) / 8)),
      };
    },
    { source: from, at: index },
  );
  return {
    name: result.name,
    type: result.type,
    bytes: Buffer.from(result.base64, 'base64'),
    width: result.width,
    height: result.height,
    top: result.top,
    bottom: result.bottom,
  };
}

/** The ```text block under the heading that starts `### 5.1 Prompt` in `docs/design/content.md`, with LF line ends. */
export function readPrompt(): string {
  const text = readFileSync(join(process.cwd(), 'docs', 'design', 'content.md'), 'utf8').replace(
    /\r\n/g,
    '\n',
  );
  const heading = text.search(/^### 5\.1 Prompt/m);
  if (heading === -1) throw new Error('no "### 5.1 Prompt" heading in content.md');
  const open = text.indexOf('```text\n', heading);
  if (open === -1) throw new Error('no ```text block under the prompt heading');
  const start = open + '```text\n'.length;
  const close = text.indexOf('\n```', start);
  if (close === -1) throw new Error('the prompt block is not closed');
  return text.slice(start, close);
}

/** Red-ish and blue-ish, for a photo that went through a JPEG or PNG encode. */
export function isRed([r, g, b]: [number, number, number]): boolean {
  return r > 180 && g < 90 && b < 90;
}

export function isBlue([r, g, b]: [number, number, number]): boolean {
  return b > 180 && r < 90 && g < 90;
}

/** The answer the specs paste: a code block, hedges, a portion word, the AI's own numbers, a food with no match, a line with no amount and a total outside the block. */
export const ANSWER = [
  "Here's my best estimate for this plate:",
  '',
  '```text',
  'Cooked white rice – ~180 g',
  'Olive oil – 1 tbsp (about 14 g)',
  'Roasted chicken breast – 150 g (31 g protein, 260 kcal)',
  'Boiled broccoli – 85 g',
  'Gochujang – 15 g',
  'Steamed carrots (35 kcal)',
  '```',
  '',
  'Total: ~710 kcal. Portions are estimates from the photo.',
].join('\n');

/** Like ANSWER, but the notes carry labelled energy (`kcal: 230 kcal`, `energy: 120 kJ`) that must not reach the page. */
export const ANSWER_LABELLED_ENERGY = [
  '```text',
  'Cooked white rice – 200 g (kcal: 230 kcal)',
  'Roasted chicken breast – 150 g (calories: 260 kcal)',
  'Olive oil – 14 g (energy: 120 kJ)',
  'Steamed carrots (calories: 35 kcal)',
  'Soup (energy: 690 kJ)',
  '```',
].join('\n');
