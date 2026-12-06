#!/usr/bin/env node
/**
 * Zero-dependency WCAG 2.1 contrast checker for `docs/design/tokens.css`.
 *
 * Parses the four theme blocks (Light, Dark, Light High Contrast, Dark High Contrast),
 * evaluates every semantic text, UI control, macro, and chart colour pair, prints a
 * Markdown report table, and exits non-zero if any pair falls below its threshold.
 *
 * Usage:
 *   node docs/design/tools/contrast.mjs
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TOKENS_PATH = resolve(__dirname, '../tokens.css');

/** Strip CSS comments so regex extraction only sees active declarations. */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Extract `--name: #rrggbb` declarations from a CSS snippet. */
function extractHexVars(block) {
  const vars = {};
  const re = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
  let match = re.exec(block);
  while (match !== null) {
    vars[match[1]] = match[2].toLowerCase();
    match = re.exec(block);
  }
  return vars;
}

/** Find the balanced brace body starting at `openBraceIndex`. */
function extractBracedBody(source, openBraceIndex) {
  let depth = 0;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex + 1, i);
    }
  }
  throw new Error('Unbalanced braces while parsing tokens.css');
}

/** Locate a selector/at-rule header and return its braced body. */
function findBlock(css, pattern) {
  const match = pattern.exec(css);
  if (!match) {
    throw new Error(`Could not find expected block matching ${String(pattern)} in tokens.css`);
  }
  const openBrace = css.indexOf('{', match.index + match[0].length - 1);
  return extractBracedBody(css, openBrace);
}

/** Parse all four theme token maps from `tokens.css`. */
function parseThemes(cssRaw) {
  const css = stripComments(cssRaw);

  const lightBaseBody = findBlock(css, /(?:^|\n):root\s*\{/);
  const darkBody = findBlock(css, /:root\[data-theme='dark'\]\s*\{/);
  const highContrastMedia = findBlock(css, /@media\s*\(prefers-contrast:\s*more\)\s*\{/);

  const lightHcBody = findBlock(highContrastMedia, /:root\s*\{/);
  const darkHcBody = findBlock(highContrastMedia, /:root\[data-theme='dark'\]\s*\{/);

  const light = extractHexVars(lightBaseBody);
  const dark = { ...light, ...extractHexVars(darkBody) };
  const lightHc = { ...light, ...extractHexVars(lightHcBody) };
  const darkHc = { ...dark, ...extractHexVars(darkHcBody) };

  return {
    Light: light,
    Dark: dark,
    'Light HC': lightHc,
    'Dark HC': darkHc,
  };
}

/** Convert `#rrggbb` into WCAG 2.1 relative luminance. */
function relativeLuminance(hex) {
  const channels = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((part) => {
    const srgb = Number.parseInt(part, 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Compute WCAG 2.1 contrast ratio between two hex colors. */
function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Audited semantic pairs.
 * - `min`: WCAG 2.2 AA threshold (4.5 for text, 3.0 for UI parts & chart lines)
 * - `hcMin`: Increased-contrast target (7.0 AAA for primary text where applicable, 4.5 for UI/charts)
 */
const PAIRS = [
  // Core text on primary surfaces
  { fg: '--text-primary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-sunken', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-interactive', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-selected', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },

  // Accent & interactive controls
  { fg: '--text-on-accent', bg: '--accent', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-hover', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--accent-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--accent', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Focus & control borders
  { fg: '--focus-ring', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--focus-ring', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-strong', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Semantic status
  { fg: '--text-on-status', bg: '--status-success', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success-text', bg: '--status-success-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-warning', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning-text', bg: '--status-warning-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-danger', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger-text', bg: '--status-danger-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-info', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info-text', bg: '--status-info-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Wellbeing-safe over-target nutrition
  { fg: '--nutrition-over-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over-text', bg: '--nutrition-over-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Macros (text labels & bar/ring fills)
  { fg: '--macro-energy-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-energy-text', bg: '--macro-energy-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-energy', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-protein-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-protein-text', bg: '--macro-protein-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-protein', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-carbs-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-carbs-text', bg: '--macro-carbs-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-carbs', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-fat-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fat-text', bg: '--macro-fat-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fat', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-fiber-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fiber-text', bg: '--macro-fiber-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fiber', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-water-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-water-text', bg: '--macro-water-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-water', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Chart series 1-6 & axes
  { fg: '--chart-1', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-2', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-3', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-4', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-5', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-6', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-axis', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
];

function main() {
  const css = readFileSync(TOKENS_PATH, 'utf8');
  const themes = parseThemes(css);
  const themeNames = Object.keys(themes);

  let failures = 0;
  let totalChecks = 0;

  const lines = [];
  lines.push('| Foreground | Background | Role | Min AA | Light | Dark | Light HC | Dark HC | Status |');
  lines.push('|---|---|---|---:|---:|---:|---:|---:|---|');

  for (const pair of PAIRS) {
    const cells = [];
    let pairOk = true;

    for (const themeName of themeNames) {
      const palette = themes[themeName];
      const fgHex = palette[pair.fg];
      const bgHex = palette[pair.bg];
      if (!fgHex || !bgHex) {
        throw new Error(`Missing token in ${themeName}: ${pair.fg}=${String(fgHex)}, ${pair.bg}=${String(bgHex)}`);
      }
      const ratio = contrastRatio(fgHex, bgHex);
      const isHc = themeName.endsWith('HC');
      const required = isHc ? pair.hcMin : pair.min;
      const ok = ratio >= required;
      totalChecks += 1;
      if (!ok) {
        failures += 1;
        pairOk = false;
      }
      const marker = ok ? '' : ' FAIL';
      cells.push(`${ratio.toFixed(2)}:1${marker}`);
    }

    lines.push(
      `| \`${pair.fg}\` | \`${pair.bg}\` | ${pair.kind} | ${pair.min.toFixed(1)}:1 | ${cells.join(' | ')} | ${pairOk ? 'PASS' : 'FAIL'} |`,
    );
  }

  console.log(lines.join('\n'));
  console.log('');
  console.log(
    `Checked ${String(PAIRS.length)} semantic pairs across ${String(themeNames.length)} themes (${String(totalChecks)} checks): ${failures === 0 ? 'ALL PASS' : `${String(failures)} FAILED`}.`,
  );

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
