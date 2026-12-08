#!/usr/bin/env node
/**
 * Generates:
 * - `.shots/directions/<slug>/contact-sheet.png` for each direction (Before + Light + Dark side by side)
 * - `.shots/directions/index.html` showing everything in one clean browser-ready overview
 *
 * Uses Playwright Chromium (already installed) with local file data URIs so zero network requests occur.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SHOTS = join(ROOT, '.shots', 'directions');
const require = createRequire(join(ROOT, 'package.json'));
const { chromium } = require('@playwright/test');

const DIRECTIONS = [
  {
    slug: 'clean-sheet',
    name: 'Direction 1: Clean Sheet',
    badge: 'Hevy Faithful',
    summary:
      'Cool #f7f9fb mist & pure white flat hairline cards in light, true #000000 OLED dark, AA-hardened Cobalt Blue (#0068d6), Figtree Variable, white-ringed circular exercise glyphs, zero drop shadows.',
  },
  {
    slug: 'graphite-grid',
    name: 'Direction 2: Graphite Grid',
    badge: 'Recommended · Castiron Precision',
    summary:
      'Mineral #f3f5f8 light & anti-smear #0e1116 deep slate dark, crisp 10px structural cards, Steel Blue actions + quiet Castiron Lavender signature on Energy/Strength, framed sweaty-hand numeric cells, tighter mobile density.',
  },
  {
    slug: 'tactile-studio',
    name: 'Direction 3: Tactile Studio',
    badge: 'Warm Journal',
    summary:
      'Warm alabaster #f8f7f4 light & warm obsidian #111110 dark, deep athletic Teal-Slate (#0f6e6e / #3ec4bd), 16px cards + full-pill controls, open Hevy-iOS mobile logger sections, soft ambient elevation.',
  },
  {
    slug: 'graphite-lavender',
    name: "Direction 2 (Lavender Revision): Graphite Lavender",
    badge: "Kavin's Pick · Castiron Lavender",
    summary:
      'Graphite Grid architecture (#f3f5f8 light, #0e1116 deep slate dark, framed 44 px cells, tonal card headers, tighter mobile density) with Castiron Lavender as the action accent (#6046b8 light / #b8a6f8 dark) and Cool Teal on Energy & Strength.',
  },
];

function dataUri(filePath) {
  const b64 = readFileSync(filePath).toString('base64');
  return `data:image/png;base64,${b64}`;
}

function buildContactSheetHtml(dir) {
  const bToday = dataUri(join(SHOTS, 'before', 'today.png'));
  const bLogger = dataUri(join(SHOTS, 'before', 'logger.png'));
  const bDiary = dataUri(join(SHOTS, 'before', 'diary.png'));
  const bDesktop = dataUri(join(SHOTS, 'before', 'desktop.png'));

  const s = (name) => dataUri(join(SHOTS, dir.slug, `${name}.png`));

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 36px 40px 44px;
    background: #111317;
    color: #f2f4f8;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    width: 1960px;
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 24px;
    margin-bottom: 28px;
    border-bottom: 1px solid #2b303a;
    padding-bottom: 18px;
  }
  h1 { margin: 0; font-size: 30px; font-weight: 700; letter-spacing: -0.02em; }
  .badge {
    display: inline-block;
    margin-left: 12px;
    padding: 4px 12px;
    border-radius: 999px;
    background: #232a36;
    color: #a9c6ff;
    font-size: 13px;
    font-weight: 600;
    vertical-align: middle;
  }
  .summary { margin: 8px 0 0; font-size: 15px; color: #a7b0be; max-width: 1300px; }
  .section-label {
    font-size: 13px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #8f9aa9;
    margin: 26px 0 12px;
  }
  .mobile-grid {
    display: grid;
    grid-template-columns: repeat(9, 1fr);
    gap: 14px;
  }
  .desktop-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 18px;
  }
  .tile {
    background: #181b21;
    border: 1px solid #2a303b;
    border-radius: 12px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .tile img {
    width: 100%;
    height: auto;
    border-radius: 7px;
    display: block;
    border: 1px solid rgba(255,255,255,0.08);
  }
  .cap {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    font-weight: 600;
    color: #d6dde8;
  }
  .sub { font-size: 11px; color: #8c97a8; font-weight: 500; }
  .tag-before { color: #c4b5fd; }
  .tag-light { color: #ffd67a; }
  .tag-dark { color: #7bc0ff; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${dir.name}<span class="badge">${dir.badge}</span></h1>
      <p class="summary">${dir.summary}</p>
    </div>
    <div class="sub">Castiron UI Refresh Proposal · 2026-12-08</div>
  </div>

  <div class="section-label">Mobile Screens (390×844) — Before (Current Dark) vs Light vs Dark</div>
  <div class="mobile-grid">
    <div class="tile"><div class="cap"><span>Today</span><span class="tag-before">Before</span></div><img src="${bToday}" /><div class="sub">Real app · Dark</div></div>
    <div class="tile"><div class="cap"><span>Today</span><span class="tag-light">Light</span></div><img src="${s('today-light')}" /><div class="sub">Real app · CSS</div></div>
    <div class="tile"><div class="cap"><span>Today</span><span class="tag-dark">Dark</span></div><img src="${s('today-dark')}" /><div class="sub">Real app · CSS</div></div>

    <div class="tile"><div class="cap"><span>Logger</span><span class="tag-before">Before</span></div><img src="${bLogger}" /><div class="sub">Real app · Dark</div></div>
    <div class="tile"><div class="cap"><span>Logger</span><span class="tag-light">Light</span></div><img src="${s('logger-light')}" /><div class="sub">Hevy-layout mock</div></div>
    <div class="tile"><div class="cap"><span>Logger</span><span class="tag-dark">Dark</span></div><img src="${s('logger-dark')}" /><div class="sub">Hevy-layout mock</div></div>

    <div class="tile"><div class="cap"><span>Food Diary</span><span class="tag-before">Before</span></div><img src="${bDiary}" /><div class="sub">Real app · Dark</div></div>
    <div class="tile"><div class="cap"><span>Food Diary</span><span class="tag-light">Light</span></div><img src="${s('diary-light')}" /><div class="sub">Real app · CSS</div></div>
    <div class="tile"><div class="cap"><span>Food Diary</span><span class="tag-dark">Dark</span></div><img src="${s('diary-dark')}" /><div class="sub">Real app · CSS</div></div>
  </div>

  <div class="section-label">Desktop Today (1440×900) — Before (Current Dark) vs Light vs Dark</div>
  <div class="desktop-grid">
    <div class="tile"><div class="cap"><span>Today Desktop</span><span class="tag-before">Before (Current Dark)</span></div><img src="${bDesktop}" /><div class="sub">Real app · 1440×900</div></div>
    <div class="tile"><div class="cap"><span>Today Desktop</span><span class="tag-light">${dir.name} · Light</span></div><img src="${s('desktop-light')}" /><div class="sub">Hevy-layout mock · 1440×900</div></div>
    <div class="tile"><div class="cap"><span>Today Desktop</span><span class="tag-dark">${dir.name} · Dark</span></div><img src="${s('desktop-dark')}" /><div class="sub">Hevy-layout mock · 1440×900</div></div>
  </div>
</body>
</html>`;
}

function buildIndexHtml() {
  const dirBlocks = DIRECTIONS.map(
    (dir) => `
    <section class="dir-section" id="${dir.slug}">
      <div class="dir-header">
        <div>
          <h2>${dir.name} <span class="badge">${dir.badge}</span></h2>
          <p class="summary">${dir.summary}</p>
        </div>
        <a class="sheet-link" href="./${dir.slug}/contact-sheet.png" target="_blank">Open contact-sheet PNG ↗</a>
      </div>

      <figure class="contact-fig">
        <img src="./${dir.slug}/contact-sheet.png" alt="${dir.name} contact sheet" loading="lazy" />
      </figure>

      <h3>Individual Screenshots (${dir.name})</h3>
      <div class="shot-grid-mobile">
        ${['today', 'logger', 'diary']
          .flatMap((screen) =>
            ['light', 'dark'].map(
              (theme) => `
          <figure class="shot-card">
            <figcaption><strong>${screen === 'diary' ? 'Food Diary' : screen === 'logger' ? 'Workout Logger' : 'Today'}</strong> · ${theme} <span class="meta">${screen === 'logger' ? 'Hevy-layout mock' : 'Real app'}</span></figcaption>
            <a href="./${dir.slug}/${screen}-${theme}.png" target="_blank"><img src="./${dir.slug}/${screen}-${theme}.png" alt="${dir.name} ${screen} ${theme}" loading="lazy" /></a>
          </figure>`,
            ),
          )
          .join('')}
      </div>
      <div class="shot-grid-desktop">
        ${['light', 'dark']
          .map(
            (theme) => `
        <figure class="shot-card">
          <figcaption><strong>Desktop Today (1440×900)</strong> · ${theme} <span class="meta">Hevy-layout mock</span></figcaption>
          <a href="./${dir.slug}/desktop-${theme}.png" target="_blank"><img src="./${dir.slug}/desktop-${theme}.png" alt="${dir.name} desktop ${theme}" loading="lazy" /></a>
        </figure>`,
          )
          .join('')}
      </div>
    </section>`,
  ).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Castiron UI Directions — Hevy-Based Visual Refresh Proposal</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #0f1216;
    color: #f1f4f8;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    line-height: 1.5;
  }
  .wrap { max-width: 1560px; margin: 0 auto; padding: 32px 28px 64px; }
  header.top {
    border-bottom: 1px solid #272e3a;
    padding-bottom: 20px;
    margin-bottom: 28px;
  }
  h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: -0.02em; }
  .lead { margin: 0 0 14px; color: #a5b0be; max-width: 900px; }
  .nav-pills { display: flex; flex-wrap: wrap; gap: 10px; }
  .nav-pills a {
    padding: 8px 14px;
    border-radius: 999px;
    background: #1a202a;
    border: 1px solid #2d3645;
    color: #d8e2f0;
    text-decoration: none;
    font-size: 14px;
    font-weight: 600;
  }
  .nav-pills a:hover { background: #232b38; }
  .dir-section {
    margin-top: 40px;
    padding-top: 28px;
    border-top: 1px solid #242b36;
  }
  .dir-header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }
  h2 { margin: 0; font-size: 22px; }
  h3 { margin: 22px 0 12px; font-size: 15px; color: #a5b0be; text-transform: uppercase; letter-spacing: 0.06em; }
  .badge {
    display: inline-block;
    margin-left: 8px;
    padding: 3px 10px;
    border-radius: 999px;
    background: #1d293e;
    color: #82bfff;
    font-size: 12px;
    vertical-align: middle;
  }
  .summary { margin: 6px 0 0; color: #a5b0be; max-width: 980px; font-size: 14px; }
  .sheet-link { color: #7ab8ff; font-size: 14px; font-weight: 600; text-decoration: none; }
  .contact-fig {
    margin: 0;
    background: #161a21;
    border: 1px solid #272e3a;
    border-radius: 12px;
    padding: 12px;
  }
  .contact-fig img { width: 100%; height: auto; border-radius: 8px; display: block; }
  .shot-grid-before {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 260px)) minmax(0, 1fr);
    gap: 14px;
    align-items: start;
  }
  .shot-grid-mobile {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 12px;
  }
  .shot-grid-desktop {
    margin-top: 14px;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .shot-card {
    margin: 0;
    background: #161a21;
    border: 1px solid #272e3a;
    border-radius: 10px;
    padding: 10px;
  }
  .shot-card figcaption {
    font-size: 12px;
    color: #d6dde8;
    margin-bottom: 8px;
    display: flex;
    justify-content: space-between;
    gap: 6px;
  }
  .shot-card .meta { color: #8c98a8; }
  .shot-card img { width: 100%; height: auto; border-radius: 6px; display: block; }
  @media (max-width: 1100px) {
    .shot-grid-mobile { grid-template-columns: repeat(3, 1fr); }
    .shot-grid-before { grid-template-columns: repeat(2, 1fr); }
    .shot-grid-desktop { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
  <div class="wrap">
    <header class="top">
      <h1>Castiron UI Refresh — Visual Directions</h1>
      <p class="lead">
        Three Hevy-inspired visual directions in Light &amp; Dark (each WCAG 2.2 AA &amp; Increased-Contrast AAA verified, self-hosted Figtree Variable OFL-1.1 with tabular numerals, zero third-party requests).
        See <code>docs/notes/UI-directions.md</code> for the full proposal, token tables, contrast audits, and implementation hour estimates.
      </p>
      <nav class="nav-pills" aria-label="Jump to section">
        <a href="#before">Before (Current Dark)</a>
        <a href="#graphite-lavender">★ Graphite Lavender (Kavin's Pick)</a>
        <a href="#clean-sheet">1 · Clean Sheet</a>
        <a href="#graphite-grid">2 · Graphite Grid</a>
        <a href="#tactile-studio">3 · Tactile Studio</a>
      </nav>
    </header>

    <section id="before">
      <h2>Before — Current Castiron (Dark Only)</h2>
      <p class="summary">Baseline dark-slate Castiron with lavender accent (#b8a6f8) and system font stack, seeded with realistic workout, nutrition, water, and body-weight data.</p>
      <div class="shot-grid-before" style="margin-top:14px">
        <figure class="shot-card">
          <figcaption><strong>Today</strong> <span class="meta">390×844 · Real app</span></figcaption>
          <a href="./before/today.png" target="_blank"><img src="./before/today.png" alt="Before Today mobile" /></a>
        </figure>
        <figure class="shot-card">
          <figcaption><strong>Workout Logger</strong> <span class="meta">390×844 · Real app</span></figcaption>
          <a href="./before/logger.png" target="_blank"><img src="./before/logger.png" alt="Before Workout Logger mobile" /></a>
        </figure>
        <figure class="shot-card">
          <figcaption><strong>Food Diary</strong> <span class="meta">390×844 · Real app</span></figcaption>
          <a href="./before/diary.png" target="_blank"><img src="./before/diary.png" alt="Before Food Diary mobile" /></a>
        </figure>
        <figure class="shot-card">
          <figcaption><strong>Desktop Today</strong> <span class="meta">1440×900 · Real app</span></figcaption>
          <a href="./before/desktop.png" target="_blank"><img src="./before/desktop.png" alt="Before Desktop Today" /></a>
        </figure>
      </div>
    </section>

    ${dirBlocks}
  </div>
</body>
</html>`;
}

async function main() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1960, height: 1100 } });
    for (const dir of DIRECTIONS) {
      const html = buildContactSheetHtml(dir);
      await page.setContent(html, { waitUntil: 'load' });
      const outPath = join(SHOTS, dir.slug, 'contact-sheet.png');
      await page.screenshot({ path: outPath, fullPage: true });
      console.log('Wrote', outPath);
    }
  } finally {
    await browser.close();
  }

  const indexPath = join(SHOTS, 'index.html');
  writeFileSync(indexPath, buildIndexHtml(), 'utf8');
  console.log('Wrote', indexPath);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
