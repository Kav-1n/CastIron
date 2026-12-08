#!/usr/bin/env node
/**
 * WCAG 2.2 AA / Increased-Contrast + Machado (2009) CVD contrast checker for the 3 UI direction
 * stylesheets under `apps/web/public/design-directions/`.
 *
 * Uses the exact same luminance, contrast ratio, pair matrix, and Machado severity-1.0 CIE76 ΔE
 * formulas as `docs/design/tools/contrast.mjs`, extended to audit all 4 theme states per direction:
 * Light, Light HC, Dark, Dark HC (plus parity between `@media (prefers-contrast: more)` and
 * `[data-contrast='more']`).
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR = resolve(__dirname, '../apps/web/public/design-directions');

const DIRECTIONS = [
  { slug: 'clean-sheet', name: 'Direction 1: Clean Sheet' },
  { slug: 'graphite-grid', name: 'Direction 2: Graphite Grid' },
  { slug: 'tactile-studio', name: 'Direction 3: Tactile Studio' },
  { slug: 'graphite-lavender', name: 'Direction 2 (Lavender revision): Graphite Lavender' },
];

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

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

function extractAllCustomProps(block) {
  const props = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g;
  let match = re.exec(block);
  while (match !== null) {
    props[match[1]] = match[2].replace(/\s+/g, ' ').trim().toLowerCase();
    match = re.exec(block);
  }
  return props;
}

function extractBracedBody(source, openBraceIndex) {
  let depth = 0;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex + 1, i);
    }
  }
  throw new Error('Unbalanced braces while parsing CSS');
}

function findBlock(css, pattern) {
  const match = pattern.exec(css);
  if (!match) {
    throw new Error(`Could not find expected block matching ${String(pattern)}`);
  }
  const openBrace = css.indexOf('{', match.index + match[0].length - 1);
  return extractBracedBody(css, openBrace);
}

function assertPropsIdentical(nameA, propsA, nameB, propsB) {
  const diffs = [];
  for (const key of new Set([...Object.keys(propsA), ...Object.keys(propsB)])) {
    if (propsA[key] !== propsB[key]) {
      diffs.push(`  ${key}: ${nameA}=${String(propsA[key])} vs ${nameB}=${String(propsB[key])}`);
    }
  }
  if (diffs.length > 0) {
    throw new Error(`HC parity drift between ${nameA} and ${nameB}:\n${diffs.join('\n')}`);
  }
}

function linearise(srgb) {
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function hexToRgb(hex) {
  return [1, 3, 5].map((idx) => Number.parseInt(hex.slice(idx, idx + 2), 16) / 255);
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(linearise);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const MACHADO_PROTAN = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];

const MACHADO_DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

const MACHADO_TRITAN = [
  [1.255528, -0.076749, -0.178779],
  [-0.078411, 0.930809, 0.147602],
  [0.004733, 0.691367, 0.3039],
];

function simulateCvdLinear(hex, matrix) {
  const [R, G, B] = hexToRgb(hex).map(linearise);
  return matrix.map((row) => Math.max(0, Math.min(1, row[0] * R + row[1] * G + row[2] * B)));
}

function linearRgbToLab([R, G, B]) {
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = (0.2126729 * R + 0.7151522 * G + 0.072175 * B) / 1.0;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [f(X), f(Y), f(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function cvdDeltaE(hexA, hexB, matrix) {
  const labA = linearRgbToLab(simulateCvdLinear(hexA, matrix));
  const labB = linearRgbToLab(simulateCvdLinear(hexB, matrix));
  return Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]);
}

const PAIRS = [
  { fg: '--text-primary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-sunken', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-interactive', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-selected', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },

  { fg: '--text-on-accent', bg: '--accent', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-hover', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-pressed', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-overlay', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-selected', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--accent-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--accent', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--focus-ring', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--focus-ring', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-strong', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },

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

  { fg: '--nutrition-over-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over-text', bg: '--nutrition-over-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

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

  { fg: '--chart-1', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-2', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-3', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-4', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-5', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-6', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-axis', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },

  { fg: '--muscle-0', bg: '--surface-raised', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-1', bg: '--muscle-0', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-2', bg: '--muscle-1', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-3', bg: '--muscle-2', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-4', bg: '--muscle-3', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-4', bg: '--muscle-0', kind: 'Ramp span', min: 3.0, hcMin: 3.0 },
  { fg: '--muscle-stroke', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
];

const CVD_GROUPS = [
  {
    name: 'Chart series 1–6 (15 pairs)',
    tokens: ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--chart-6'],
    minDeltaE: 10,
  },
  {
    name: 'Core macros (6 pairs)',
    tokens: ['--macro-energy', '--macro-protein', '--macro-carbs', '--macro-fat'],
    minDeltaE: 10,
  },
];

function parseDirectionThemes(slug, css) {
  const esc = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lightBody = findBlock(css, new RegExp(`(?:^|\\n):root\\[data-direction='${esc}'\\]\\[data-theme='light'\\]\\s*\\{`));
  const darkBody = findBlock(css, new RegExp(`(?:^|\\n):root\\[data-direction='${esc}'\\]\\[data-theme='dark'\\]\\s*\\{`));
  const lightHcAttrBody = findBlock(
    css,
    new RegExp(`(?:^|\\n):root\\[data-direction='${esc}'\\]\\[data-theme='light'\\]\\[data-contrast='more'\\]\\s*\\{`),
  );
  const darkHcAttrBody = findBlock(
    css,
    new RegExp(`(?:^|\\n):root\\[data-direction='${esc}'\\]\\[data-theme='dark'\\]\\[data-contrast='more'\\]\\s*\\{`),
  );

  const hcMediaOuter = findBlock(css, /@media\s*\(prefers-contrast:\s*more\)\s*\{/);
  const lightHcMediaBody = findBlock(
    hcMediaOuter,
    new RegExp(`:root\\[data-direction='${esc}'\\]\\[data-theme='light'\\]\\s*\\{`),
  );
  const darkHcMediaBody = findBlock(
    hcMediaOuter,
    new RegExp(`:root\\[data-direction='${esc}'\\]\\[data-theme='dark'\\]\\s*\\{`),
  );

  assertPropsIdentical(
    `${slug} media(prefers-contrast:more) light`,
    extractAllCustomProps(lightHcMediaBody),
    `${slug} [data-contrast='more'] light`,
    extractAllCustomProps(lightHcAttrBody),
  );
  assertPropsIdentical(
    `${slug} media(prefers-contrast:more) dark`,
    extractAllCustomProps(darkHcMediaBody),
    `${slug} [data-contrast='more'] dark`,
    extractAllCustomProps(darkHcAttrBody),
  );

  const light = extractHexVars(lightBody);
  const dark = extractHexVars(darkBody);
  return {
    Light: light,
    'Light HC': { ...light, ...extractHexVars(lightHcAttrBody) },
    Dark: dark,
    'Dark HC': { ...dark, ...extractHexVars(darkHcAttrBody) },
  };
}

let grandFailures = 0;

for (const dir of DIRECTIONS) {
  const path = resolve(DIR, `${dir.slug}.css`);
  const css = stripComments(readFileSync(path, 'utf8'));
  const themes = parseDirectionThemes(dir.slug, css);
  const themeNames = Object.keys(themes);

  let failures = 0;
  let totalChecks = 0;
  const failLines = [];
  const tableLines = [];

  tableLines.push(`### ${dir.name} (\`${dir.slug}\`)`);
  tableLines.push('| Foreground | Background | Role | Min / HC | Light | Light HC | Dark | Dark HC | Status |');
  tableLines.push('|---|---|---|---:|---:|---:|---:|---:|---|');

  for (const pair of PAIRS) {
    const cells = [];
    let pairOk = true;
    for (const themeName of themeNames) {
      const palette = themes[themeName];
      const fgHex = palette[pair.fg];
      const bgHex = palette[pair.bg];
      if (!fgHex || !bgHex) {
        throw new Error(`Missing token in ${dir.slug} ${themeName}: ${pair.fg}=${String(fgHex)} ${pair.bg}=${String(bgHex)}`);
      }
      const ratio = contrastRatio(fgHex, bgHex);
      const isHc = themeName.endsWith('HC');
      const required = isHc ? pair.hcMin : pair.min;
      const ok = ratio >= required;
      totalChecks += 1;
      if (!ok) {
        failures += 1;
        pairOk = false;
        failLines.push(`  FAIL [${dir.slug} / ${themeName}] ${pair.fg} (${fgHex}) on ${pair.bg} (${bgHex}) = ${ratio.toFixed(2)}:1 < ${required.toFixed(1)}:1`);
      }
      cells.push(`${ratio.toFixed(2)}:1${ok ? '' : ' FAIL'}`);
    }
    tableLines.push(
      `| \`${pair.fg}\` | \`${pair.bg}\` | ${pair.kind} | ${pair.min.toFixed(1)} / ${pair.hcMin.toFixed(1)} | ${cells.join(' | ')} | ${pairOk ? 'PASS' : 'FAIL'} |`,
    );
  }

  const cvdLines = [];
  cvdLines.push('| Group | Theme | Min protan ΔE | Min deutan ΔE | Min tritan ΔE (info) | Status |');
  cvdLines.push('|---|---|---:|---:|---:|---|');

  for (const group of CVD_GROUPS) {
    for (const themeName of themeNames) {
      const palette = themes[themeName];
      let minP = { val: Infinity, pair: '' };
      let minD = { val: Infinity, pair: '' };
      let minT = { val: Infinity, pair: '' };
      let groupOk = true;

      for (let i = 0; i < group.tokens.length; i += 1) {
        for (let j = i + 1; j < group.tokens.length; j += 1) {
          const tokA = group.tokens[i];
          const tokB = group.tokens[j];
          const p = cvdDeltaE(palette[tokA], palette[tokB], MACHADO_PROTAN);
          const d = cvdDeltaE(palette[tokA], palette[tokB], MACHADO_DEUTAN);
          const t = cvdDeltaE(palette[tokA], palette[tokB], MACHADO_TRITAN);
          const pairLabel = `${tokA.replace(/^--(chart|macro)-/, '')}/${tokB.replace(/^--(chart|macro)-/, '')}`;
          totalChecks += 2;
          if (p < minP.val) minP = { val: p, pair: pairLabel };
          if (d < minD.val) minD = { val: d, pair: pairLabel };
          if (t < minT.val) minT = { val: t, pair: pairLabel };
          if (p < group.minDeltaE || d < group.minDeltaE) {
            failures += (p < group.minDeltaE ? 1 : 0) + (d < group.minDeltaE ? 1 : 0);
            groupOk = false;
            failLines.push(`  CVD FAIL [${dir.slug} / ${themeName}] ${tokA} vs ${tokB}: protan=${p.toFixed(1)}, deutan=${d.toFixed(1)}`);
          }
        }
      }
      cvdLines.push(
        `| ${group.name} | ${themeName} | ${minP.val.toFixed(1)} (${minP.pair}) | ${minD.val.toFixed(1)} (${minD.pair}) | ${minT.val.toFixed(1)} (${minT.pair}) | ${groupOk ? 'PASS' : 'FAIL'} |`,
      );
    }
  }

  if (process.argv.includes('--markdown')) {
    console.log(tableLines.join('\n'));
    console.log('');
    console.log(cvdLines.join('\n'));
    console.log('');
  } else {
    console.log(`${dir.name}: ${totalChecks} checks — ${failures === 0 ? 'ALL PASS' : `${failures} FAILED`}`);
    if (failLines.length > 0) console.log(failLines.join('\n'));
    console.log(cvdLines.join('\n'));
    console.log('');
  }
  grandFailures += failures;
}

if (grandFailures > 0) {
  process.exitCode = 1;
}
