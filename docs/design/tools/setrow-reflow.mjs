#!/usr/bin/env node
/**
 * Playwright Chromium verification model for `SetRow` container-query reflow
 * (`docs/design/components.md` §4.5).
 *
 * Renders the documented `SetRow` grid inside every documented set-list container width
 * (722 px desktop 1440, 332 px iPhone 390, 306 px desktop 1024 split, 280 px narrow 320),
 * steps root font-size from 0.875x (14 px) to 3.0x (48 px) in 0.005 increments, and asserts
 * zero horizontal overflow on every row, every cell, and the page.
 *
 * Usage:
 *   node docs/design/tools/setrow-reflow.mjs
 */

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../../..');
const require = createRequire(resolve(ROOT, 'package.json'));
const { chromium } = require('@playwright/test');

const CONTAINERS = [
  { label: 'Desktop 1440 pane', width: 722 },
  { label: 'iPhone 390 card', width: 332 },
  { label: 'Desktop 1024 split', width: 306 },
  { label: 'Narrow 320 card', width: 280 },
];

const SCALE_MIN = 0.875;
const SCALE_MAX = 3.0;
const SCALE_STEP = 0.005;

const HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      *, *::before, *::after { box-sizing: border-box; }
      html { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; font-variant-numeric: tabular-nums; }
      body { margin: 0; padding: 0 0 0 8px; }
      .set-list {
        container-type: inline-size;
        container-name: set-list;
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
      }
      /* Stage 0 (> 20.25rem): Set 44px | Prev 3.25rem | Weight 3.5rem | Reps 3rem | RIR 2.75rem | Check 44px */
      .set-row {
        display: grid;
        grid-template-columns:
          44px
          minmax(3.25rem, 1fr)
          minmax(3.5rem, 1fr)
          minmax(3rem, 1fr)
          minmax(2.75rem, 1fr)
          44px;
        gap: 0.25rem;
        align-items: center;
        /* UI-refresh B2: the completed-row bar (3 px) and its 1 px gap hang into the card's
           0.5rem inline padding, so the cells keep the full container width. */
        border-inline-start: 3px solid transparent;
        margin-inline-start: -4px;
        padding-inline: 1px 0;
      }
      .cell {
        min-width: 0;
        min-height: 44px;
        border: 1px solid #7c858f;
        border-radius: 6px;
        font: inherit;
        font-size: 1rem;
        font-weight: 600;
        padding: 0 0.25rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        overflow: hidden;
      }
      .badge, .check {
        width: 44px;
        min-width: 44px;
        min-height: 44px;
        border: 1px solid #7c858f;
        border-radius: 6px;
        font: inherit;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .prev {
        min-width: 0;
        font-size: 0.875rem;
        white-space: nowrap;
        overflow: hidden;
      }
      .sub-line { display: none; }

      /* Stage 1 (<= 20.25rem): Previous moves to sub-line under Set */
      @container set-list (max-width: 20.25rem) {
        .set-row {
          grid-template-columns:
            44px
            minmax(3.5rem, 1fr)
            minmax(3rem, 1fr)
            minmax(2.75rem, 1fr)
            44px;
        }
        .prev {
          grid-column: 1 / -1;
          grid-row: 2;
          font-size: 0.875rem;
        }
      }

      /* Stage 2 (<= 16.75rem): RIR also moves to sub-line beside Previous */
      @container set-list (max-width: 16.75rem) {
        .set-row {
          grid-template-columns:
            44px
            minmax(3.5rem, 1fr)
            minmax(3rem, 1fr)
            44px;
        }
        .prev {
          grid-column: 1 / span 2;
          grid-row: 2;
        }
        .rir {
          grid-column: 3 / -1;
          grid-row: 2;
        }
      }

      /* Stage 3 (<= 13.75rem): flex-wrap across lines, never scrolls sideways */
      @container set-list (max-width: 13.75rem) {
        .set-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.25rem;
        }
        .cell {
          flex: 1 1 auto;
          max-width: 100%;
        }
        .weight { min-width: min(3.5rem, 100%); }
        .reps { min-width: min(3rem, 100%); }
        .rir { min-width: min(2.75rem, 100%); }
        .prev { flex: 1 0 100%; white-space: normal; }
      }
    </style>
  </head>
  <body>
    <div id="host" class="set-list">
      <div class="set-row" id="row">
        <button class="badge" type="button">2</button>
        <span class="prev" id="prev">100×10</span>
        <button class="cell weight" id="weight" type="button">102.5</button>
        <button class="cell reps" id="reps" type="button">12</button>
        <button class="cell rir" id="rir" type="button">2.5</button>
        <span class="check" id="check">✓</span>
      </div>
    </div>
  </body>
</html>`;

async function main() {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
    const page = await context.newPage();
    await page.setContent(HTML, { waitUntil: 'load' });

    const steps = Math.round((SCALE_MAX - SCALE_MIN) / SCALE_STEP);
    let globalMaxOverflow = 0;
    const summaries = [];

    for (const container of CONTAINERS) {
      // +8 px: the body's inline-start padding stands in for the card padding the row bar hangs into.
      await page.setViewportSize({ width: container.width + 8, height: 600 });
      await page.evaluate((w) => {
        globalThis.document.getElementById('host').style.width = `${String(w)}px`;
      }, container.width);

      const result = await page.evaluate(
        ({ min, step, count }) => {
          const doc = globalThis.document;
          let maxRowOverflow = 0;
          let maxCellOverflow = 0;
          let maxPageOverflow = 0;
          let worstDetail = null;
          const engage = {};
          const row = doc.getElementById('row');
          const cells = [
            doc.getElementById('prev'),
            doc.getElementById('weight'),
            doc.getElementById('reps'),
            doc.getElementById('rir'),
          ];

          for (let i = 0; i <= count; i += 1) {
            const scale = Number((min + i * step).toFixed(4));
            const rootPx = 16 * scale;
            doc.documentElement.style.fontSize = `${String(rootPx)}px`;

            const style = globalThis.getComputedStyle(row);
            let stage = 0;
            if (style.display === 'flex') {
              stage = 3;
            } else {
              const colCount = style.gridTemplateColumns.split(/\s+/).length;
              if (colCount === 6) stage = 0;
              else if (colCount === 5) stage = 1;
              else if (colCount === 4) stage = 2;
            }
            if (engage[stage] === undefined) engage[stage] = scale;

            const rowOverflow = Math.max(0, row.scrollWidth - row.clientWidth);
            const pageOverflow = Math.max(
              0,
              doc.documentElement.scrollWidth - doc.documentElement.clientWidth,
            );
            let cellOverflow = 0;
            let worstCellId = '';
            for (const cell of cells) {
              const ov = Math.max(0, cell.scrollWidth - cell.clientWidth);
              if (ov > cellOverflow) {
                cellOverflow = ov;
                worstCellId = cell.id;
              }
            }

            if (rowOverflow > maxRowOverflow) {
              maxRowOverflow = rowOverflow;
              worstDetail = { kind: 'row', scale, stage, overflow: rowOverflow };
            }
            if (cellOverflow > maxCellOverflow) {
              maxCellOverflow = cellOverflow;
              if (!worstDetail || cellOverflow > worstDetail.overflow) {
                worstDetail = { kind: `cell:${worstCellId}`, scale, stage, overflow: cellOverflow };
              }
            }
            if (pageOverflow > maxPageOverflow) {
              maxPageOverflow = pageOverflow;
            }
          }

          return { maxRowOverflow, maxCellOverflow, maxPageOverflow, worstDetail, engage };
        },
        { min: SCALE_MIN, step: SCALE_STEP, count: steps },
      );

      const containerMax = Math.max(
        result.maxRowOverflow,
        result.maxCellOverflow,
        result.maxPageOverflow,
      );
      globalMaxOverflow = Math.max(globalMaxOverflow, containerMax);
      summaries.push({ container, ...result });
    }

    console.log(
      '| Container | Width | Max row overflow | Max cell overflow | Max page overflow | Stage engage scales (0 / 1 / 2 / 3) |',
    );
    console.log('|---|---:|---:|---:|---:|---|');
    for (const s of summaries) {
      const stages = [0, 1, 2, 3]
        .map((st) => (s.engage[st] === undefined ? '—' : `${s.engage[st].toFixed(3)}×`))
        .join(' / ');
      console.log(
        `| ${s.container.label} | ${String(s.container.width)} px | ${String(s.maxRowOverflow)} px | ${String(s.maxCellOverflow)} px | ${String(s.maxPageOverflow)} px | ${stages} |`,
      );
      if (s.worstDetail && s.worstDetail.overflow > 0) {
        console.log(`  WORST: ${JSON.stringify(s.worstDetail)}`);
      }
    }

    console.log('');
    console.log(
      `Tested ${String(CONTAINERS.length)} widths × ${String(steps + 1)} scales (${SCALE_MIN}×–${SCALE_MAX}×, step ${SCALE_STEP}): max overflow = ${String(globalMaxOverflow)} px.`,
    );
    if (globalMaxOverflow > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

await main();
