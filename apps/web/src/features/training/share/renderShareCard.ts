/**
 * Zero-dependency `<canvas>` 1080×1350 PNG renderer for Workout Share Cards (PRD TR-11; ARCH §13).
 *
 * - Draws strictly via 2D `fillText` and geometric primitives (never HTML, never SVG `foreignObject`,
 *   never external fonts or network assets).
 * - Follows the active theme: every colour is read from the `:root` design tokens via
 *   `getComputedStyle` at render time, so the card matches what the user sees (light, dark, or
 *   increased contrast). Zero hard-coded colour literals in `share/`; system colours are the only
 *   fallback. Every text/background pair it draws is a token pair rated 4.5:1 in both themes
 *   (`share.test.ts`, UI-refresh B7).
 * - Uses the exact system font stack `system-ui, -apple-system, "Segoe UI", sans-serif` with
 *   `600 48px` title scale and proportional body sizes, truncating every text field with `"…"`.
 */
import { SHARE_CARD_COPY } from './copy';
import { truncateTextByWidth, type ShareCardData } from './shareCardData';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

export const SHARE_CARD_FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const SHARE_CARD_TITLE_FONT = `600 48px ${SHARE_CARD_FONT_FAMILY}`;

export interface ShareCardPalette {
  readonly surfaceCanvas: string;
  readonly surfaceRaised: string;
  readonly borderSubtle: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textTertiary: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly accentText: string;
}

function readToken(style: CSSStyleDeclaration, token: string, systemFallback: string): string {
  const val = style.getPropertyValue(token).trim();
  return val.length > 0 ? val : systemFallback;
}

/** Reads the active theme's design tokens from `root` via `getComputedStyle` (no colour literals). */
export function readShareCardPalette(root: Element = document.documentElement): ShareCardPalette {
  const style = window.getComputedStyle(root);
  return {
    surfaceCanvas: readToken(style, '--surface-canvas', 'Canvas'),
    surfaceRaised: readToken(style, '--surface-raised', 'Canvas'),
    borderSubtle: readToken(style, '--border-subtle', 'GrayText'),
    textPrimary: readToken(style, '--text-primary', 'CanvasText'),
    textSecondary: readToken(style, '--text-secondary', 'GrayText'),
    textTertiary: readToken(style, '--text-tertiary', 'GrayText'),
    accent: readToken(style, '--accent', 'Highlight'),
    accentSoft: readToken(style, '--accent-soft', 'Canvas'),
    accentText: readToken(style, '--accent-text', 'Highlight'),
  };
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
): string {
  const fitted = truncateTextByWidth(text, maxWidth, (s) => ctx.measureText(s).width);
  if (fitted.length > 0) {
    ctx.fillText(fitted, x, y);
  }
  return fitted;
}

/**
 * Draws the 1080×1350 workout summary card onto `ctx`.
 * Returns the list of all rendered text lines (useful for testing privacy & truncation invariants).
 */
export function drawShareCardToContext(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  palette: ShareCardPalette,
): string[] {
  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;
  const padX = 72;
  const contentW = W - padX * 2;
  const drawnLines: string[] = [];

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  // Background
  ctx.fillStyle = palette.surfaceCanvas;
  ctx.fillRect(0, 0, W, H);

  // Top accent strip
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, W, 12);

  // Brand header
  ctx.fillStyle = palette.accentText;
  ctx.font = `600 26px ${SHARE_CARD_FONT_FAMILY}`;
  drawnLines.push(
    drawTruncatedText(ctx, SHARE_CARD_COPY.brandTitle.toUpperCase(), padX, 56, contentW),
  );

  // Workout title (exact spec font: `600 48px system-ui, -apple-system, "Segoe UI", sans-serif`)
  ctx.fillStyle = palette.textPrimary;
  ctx.font = SHARE_CARD_TITLE_FONT;
  drawnLines.push(drawTruncatedText(ctx, data.workoutName, padX, 108, contentW));

  // Date & duration subtitle
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `500 28px ${SHARE_CARD_FONT_FAMILY}`;
  drawnLines.push(
    drawTruncatedText(ctx, `${data.dateText} · ${data.durationText}`, padX, 178, contentW),
  );

  // 3 KPI tiles (Duration · Working sets · PRs)
  const kpiY = 248;
  const kpiGap = 24;
  const kpiW = (contentW - kpiGap * 2) / 3;
  const kpiH = 148;
  const kpis = [
    { label: SHARE_CARD_COPY.durationLabel, value: data.durationText, highlight: false },
    { label: SHARE_CARD_COPY.workingSetsLabel, value: data.workingSetsText, highlight: false },
    { label: SHARE_CARD_COPY.prsLabel, value: data.prsText, highlight: data.prCount > 0 },
  ] as const;

  kpis.forEach((kpi, idx) => {
    const x = padX + idx * (kpiW + kpiGap);
    fillRoundedRect(ctx, x, kpiY, kpiW, kpiH, 20);
    ctx.fillStyle = kpi.highlight ? palette.accentSoft : palette.surfaceRaised;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = kpi.highlight ? palette.accent : palette.borderSubtle;
    ctx.stroke();

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `500 24px ${SHARE_CARD_FONT_FAMILY}`;
    drawnLines.push(drawTruncatedText(ctx, kpi.label, x + 24, kpiY + 24, kpiW - 48));

    ctx.fillStyle = kpi.highlight ? palette.accentText : palette.textPrimary;
    ctx.font = `600 42px ${SHARE_CARD_FONT_FAMILY}`;
    drawnLines.push(drawTruncatedText(ctx, kpi.value, x + 24, kpiY + 68, kpiW - 48));
  });

  // Exercises panel
  const listY = 432;
  const listH = 810;
  fillRoundedRect(ctx, padX, listY, contentW, listH, 24);
  ctx.fillStyle = palette.surfaceRaised;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.borderSubtle;
  ctx.stroke();

  const innerPadX = 36;
  const innerW = contentW - innerPadX * 2;

  ctx.fillStyle = palette.textSecondary;
  ctx.font = `600 24px ${SHARE_CARD_FONT_FAMILY}`;
  drawnLines.push(
    drawTruncatedText(
      ctx,
      SHARE_CARD_COPY.exercisesHeading.toUpperCase(),
      padX + innerPadX,
      listY + 28,
      innerW,
    ),
  );

  if (data.exercises.length === 0) {
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `500 28px ${SHARE_CARD_FONT_FAMILY}`;
    drawnLines.push(
      drawTruncatedText(
        ctx,
        SHARE_CARD_COPY.noExercisesLabel,
        padX + innerPadX,
        listY + 96,
        innerW,
      ),
    );
  } else {
    const rowStartY = listY + 76;
    const rowHeight = 84;
    const rightColMaxW = 360;
    const colGap = 24;
    const nameMaxW = innerW - rightColMaxW - colGap;

    data.exercises.forEach((row, index) => {
      const y = rowStartY + index * rowHeight;

      if (index > 0) {
        ctx.fillStyle = palette.borderSubtle;
        ctx.fillRect(padX + innerPadX, y, innerW, 2);
      }

      // Exercise name (left)
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `600 28px ${SHARE_CARD_FONT_FAMILY}`;
      drawnLines.push(drawTruncatedText(ctx, row.name, padX + innerPadX, y + 16, nameMaxW));

      // Set count (under name or inline)
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 22px ${SHARE_CARD_FONT_FAMILY}`;
      drawnLines.push(drawTruncatedText(ctx, row.setCountText, padX + innerPadX, y + 50, nameMaxW));

      // Best set (right-aligned)
      if (row.bestSetText) {
        ctx.textAlign = 'right';
        ctx.fillStyle = palette.accentText;
        ctx.font = `600 26px ${SHARE_CARD_FONT_FAMILY}`;
        const fittedBest = truncateTextByWidth(
          row.bestSetText,
          rightColMaxW,
          (s) => ctx.measureText(s).width,
        );
        ctx.fillText(fittedBest, padX + innerPadX + innerW, y + 28);
        drawnLines.push(fittedBest);
      }
    });

    if (data.extraExerciseCount > 0) {
      const moreY = rowStartY + data.exercises.length * rowHeight + 12;
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.textTertiary;
      ctx.font = `500 22px ${SHARE_CARD_FONT_FAMILY}`;
      drawnLines.push(
        drawTruncatedText(
          ctx,
          SHARE_CARD_COPY.moreExercises(data.extraExerciseCount),
          padX + innerPadX,
          moreY,
          innerW,
        ),
      );
    }
  }

  // Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textTertiary;
  ctx.font = `500 22px ${SHARE_CARD_FONT_FAMILY}`;
  drawnLines.push(drawTruncatedText(ctx, SHARE_CARD_COPY.brandTitle, padX, H - 72, contentW));

  return drawnLines;
}

/**
 * Renders the 1080×1350 workout summary PNG blob on an off-screen `<canvas>`.
 */
export async function renderShareCardPng(
  data: ShareCardData,
  root: Element = document.documentElement,
): Promise<{ readonly blob: Blob; readonly drawnLines: readonly string[] }> {
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable.');
  }

  const palette = readShareCardPalette(root);
  const drawnLines = drawShareCardToContext(ctx, data, palette);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) {
        resolve(result);
      } else {
        reject(new Error('Could not encode PNG share card.'));
      }
    }, 'image/png');
  });

  return { blob, drawnLines };
}
