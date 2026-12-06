/*
 * Renders icons/mark.svg to the PNG icons the PWA needs, using the Chromium that Playwright already
 * installs for E2E. Run `npm run icons -w @castiron/web` after editing the mark. Output is committed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(resolve(root, 'icons/mark.svg'), 'utf8');
const outputs = [
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  // The open-C mark sits inside the 80% maskable safe zone (outer stroke radius ~178 px <= 205 px),
  // so the same art serves as the maskable icon.
  ['public/icons/icon-maskable-512.png', 512],
  ['public/apple-touch-icon.png', 180],
];

mkdirSync(resolve(root, 'public/icons'), { recursive: true });
const browser = await chromium.launch();
try {
  for (const [file, size] of outputs) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<html><body style="margin:0">${svg.replace('<svg ', `<svg style="display:block;width:${size}px;height:${size}px" `)}</body></html>`,
    );
    const png = await page.screenshot({ type: 'png', omitBackground: false });
    writeFileSync(resolve(root, file), png);
    await page.close();
    console.log(`wrote ${file} (${size}x${size}, ${png.length} bytes)`);
  }
} finally {
  await browser.close();
}
