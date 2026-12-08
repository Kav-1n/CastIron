/**
 * Regenerates `bodyArt.ts` from an unpacked `react-native-body-highlighter@3.2.0` package
 * and formats the result with the repository Prettier configuration.
 *
 * Usage:
 *   mkdir -p /tmp/rnbh
 *   npm pack react-native-body-highlighter@3.2.0 --pack-destination /tmp/rnbh
 *   tar -xzf /tmp/rnbh/react-native-body-highlighter-3.2.0.tgz -C /tmp/rnbh
 *   node apps/web/src/features/training/components/muscle-map/generate-body-art.mjs /tmp/rnbh/package
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = process.argv[2];

if (!pkgDir) {
  console.error('Usage: node generate-body-art.mjs <unpacked-react-native-body-highlighter-dir>');
  process.exit(1);
}

const require = createRequire(import.meta.url);
const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
const licenseText = fs.readFileSync(path.join(pkgDir, 'LICENSE'), 'utf8').trim();
const { bodyFront } = require(path.join(pkgDir, 'dist/assets/bodyFront.js'));
const { bodyBack } = require(path.join(pkgDir, 'dist/assets/bodyBack.js'));
const wrapperSrc = fs.readFileSync(path.join(pkgDir, 'dist/components/SvgMaleWrapper.js'), 'utf8');
const wrapperPaths = [...wrapperSrc.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);

if (wrapperPaths.length !== 2) {
  throw new Error(
    `Expected 2 outline paths in SvgMaleWrapper.js, got ${String(wrapperPaths.length)}`,
  );
}

const CMD_ARITY = { M: 2, L: 2, T: 2, H: 1, V: 1, Q: 4, S: 4, C: 6, A: 7, Z: 0 };

function parsePath(d) {
  const segs = [];
  let pos = 0;
  const len = d.length;
  const skipWs = () => {
    while (pos < len && /[\s,]/.test(d[pos])) pos += 1;
  };
  const readNum = () => {
    skipWs();
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(pos));
    if (!m) throw new Error(`Expected number at ${String(pos)} in path`);
    pos += m[0].length;
    return Number(m[0]);
  };
  const readFlag = () => {
    skipWs();
    const ch = d[pos];
    if (ch !== '0' && ch !== '1') throw new Error(`Expected arc flag at ${String(pos)} in path`);
    pos += 1;
    return Number(ch);
  };

  let cmd = '';
  while (true) {
    skipWs();
    if (pos >= len) break;
    if (/[AaCcHhLlMmQqSsTtVvZz]/.test(d[pos])) {
      cmd = d[pos];
      pos += 1;
    } else if (cmd === 'M') {
      cmd = 'L';
    } else if (cmd === 'm') {
      cmd = 'l';
    }
    const upper = cmd.toUpperCase();
    if (upper === 'Z') {
      segs.push({ cmd: 'Z', args: [] });
      continue;
    }
    if (upper === 'A') {
      segs.push({
        cmd,
        args: [readNum(), readNum(), readNum(), readFlag(), readFlag(), readNum(), readNum()],
      });
    } else {
      const arity = CMD_ARITY[upper];
      const args = [];
      for (let k = 0; k < arity; k += 1) args.push(readNum());
      segs.push({ cmd, args });
    }
  }
  return segs;
}

function fmt(n, dec) {
  const r = Number(n.toFixed(dec));
  return Object.is(r, -0) ? '0' : String(r);
}

/**
 * Error-compensated coordinate rounding: tracks exact cursor position and rounds each
 * absolute vertex to `dec` decimal places (keeping arc radii at >= 1dp so small corner
 * arcs never collapse), eliminating cumulative drift on relative SVG commands.
 */
function optimizePath(d, dec) {
  const segs = parsePath(d);
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let ex = 0;
  let ey = 0;
  let esx = 0;
  let esy = 0;
  const out = [];
  let prevCmd = '';

  const pushNum = (s) => {
    if (out.length > 0) {
      const prev = out[out.length - 1];
      if (!/[A-Za-z]$/.test(prev) && !s.startsWith('-')) {
        out.push(` ${s}`);
        return;
      }
    }
    out.push(s);
  };

  for (const { cmd, args } of segs) {
    if (cmd === 'Z') {
      out.push('Z');
      prevCmd = 'Z';
      cx = sx;
      cy = sy;
      ex = esx;
      ey = esy;
      continue;
    }
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    const canOmit = prevCmd === cmd && upper !== 'M';
    if (!canOmit) out.push(cmd);
    prevCmd = cmd;

    const emitX = (absX) => {
      const rx = Number(absX.toFixed(dec));
      pushNum(fmt(rel ? rx - ex : rx, dec));
      return rx;
    };
    const emitY = (absY) => {
      const ry = Number(absY.toFixed(dec));
      pushNum(fmt(rel ? ry - ey : ry, dec));
      return ry;
    };

    if (upper === 'M' || upper === 'L' || upper === 'T') {
      const nx = rel ? cx + args[0] : args[0];
      const ny = rel ? cy + args[1] : args[1];
      const rx = emitX(nx);
      const ry = emitY(ny);
      cx = nx;
      cy = ny;
      ex = rx;
      ey = ry;
      if (upper === 'M') {
        sx = cx;
        sy = cy;
        esx = ex;
        esy = ey;
      }
    } else if (upper === 'H') {
      const nx = rel ? cx + args[0] : args[0];
      const rx = emitX(nx);
      cx = nx;
      ex = rx;
    } else if (upper === 'V') {
      const ny = rel ? cy + args[0] : args[0];
      const ry = emitY(ny);
      cy = ny;
      ey = ry;
    } else if (upper === 'Q' || upper === 'S') {
      const x1 = rel ? cx + args[0] : args[0];
      const y1 = rel ? cy + args[1] : args[1];
      const nx = rel ? cx + args[2] : args[2];
      const ny = rel ? cy + args[3] : args[3];
      emitX(x1);
      emitY(y1);
      const rx = emitX(nx);
      const ry = emitY(ny);
      cx = nx;
      cy = ny;
      ex = rx;
      ey = ry;
    } else if (upper === 'C') {
      const x1 = rel ? cx + args[0] : args[0];
      const y1 = rel ? cy + args[1] : args[1];
      const x2 = rel ? cx + args[2] : args[2];
      const y2 = rel ? cy + args[3] : args[3];
      const nx = rel ? cx + args[4] : args[4];
      const ny = rel ? cy + args[5] : args[5];
      emitX(x1);
      emitY(y1);
      emitX(x2);
      emitY(y2);
      const rx = emitX(nx);
      const ry = emitY(ny);
      cx = nx;
      cy = ny;
      ex = rx;
      ey = ry;
    } else if (upper === 'A') {
      const rDec = Math.max(dec, 1);
      pushNum(fmt(args[0], rDec));
      pushNum(fmt(args[1], rDec));
      pushNum(fmt(args[2], dec));
      pushNum(String(args[3]));
      pushNum(String(args[4]));
      const nx = rel ? cx + args[5] : args[5];
      const ny = rel ? cy + args[6] : args[6];
      const rx = emitX(nx);
      const ry = emitY(ny);
      cx = nx;
      cy = ny;
      ex = rx;
      ey = ry;
    }
  }
  return out.join('');
}

const DIRECT_MAP = {
  abs: 'abdominals',
  obliques: 'abdominals',
  adductors: 'adductors',
  biceps: 'biceps',
  calves: 'calves',
  chest: 'chest',
  forearm: 'forearms',
  hamstring: 'hamstrings',
  'lower-back': 'lower-back',
  neck: 'neck',
  quadriceps: 'quadriceps',
  deltoids: 'shoulders',
  trapezius: 'traps',
  triceps: 'triceps',
};

function allPaths(part) {
  return [...(part.path.common ?? []), ...(part.path.left ?? []), ...(part.path.right ?? [])].map(
    (d) => optimizePath(d, 0),
  );
}

function buildFrontParts(rawFront) {
  const parts = [];
  let absCombined = false;
  const absRaw = rawFront.find((p) => p.slug === 'abs');
  const obliquesRaw = rawFront.find((p) => p.slug === 'obliques');

  for (const part of rawFront) {
    if (part.slug === 'obliques' || part.slug === 'abs') {
      if (absCombined) continue;
      absCombined = true;
      if (!absRaw || !obliquesRaw) {
        throw new Error('Expected both abs and obliques slugs in bodyFront.js');
      }
      // Combine upstream `abs` (rectus abdominis) and `obliques` into one unified `abdominals`
      // interactive region so oblique exercises (e.g. Side Bridge) highlight both without
      // creating duplicate front tab stops.
      parts.push({
        id: 'front-abdominals',
        muscle: 'abdominals',
        slug: 'abs+obliques',
        paths: [...allPaths(absRaw), ...allPaths(obliquesRaw)],
      });
      continue;
    }

    const muscle = DIRECT_MAP[part.slug] ?? null;
    parts.push({
      id: `front-${part.slug}`,
      muscle,
      slug: part.slug,
      paths: allPaths(part),
    });
  }
  return parts;
}

function buildBackParts(rawBack) {
  const parts = [];
  for (const part of rawBack) {
    if (part.slug === 'upper-back') {
      // Verified visually per sub-path:
      // - middle-back: infraspinatus & teres minor (upper outer shoulder blade): left[0], right[0]
      //   (the art has no separate rhomboid or mid-trapezius region)
      // - lats: latissimus dorsi (left[1], right[2]) + teres major (left[2], right[1])
      const left = part.path.left ?? [];
      const right = part.path.right ?? [];
      if (left.length !== 3 || right.length !== 3) {
        throw new Error(`Expected 3 upper-back paths per side, got ${left.length}/${right.length}`);
      }
      parts.push({
        id: 'back-middle-back',
        muscle: 'middle-back',
        slug: 'upper-back',
        paths: [left[0], right[0]].map((d) => optimizePath(d, 0)),
      });
      parts.push({
        id: 'back-lats',
        muscle: 'lats',
        slug: 'upper-back',
        paths: [left[1], left[2], right[2], right[1]].map((d) => optimizePath(d, 0)),
      });
      continue;
    }

    if (part.slug === 'gluteal') {
      // Verified visually per sub-path:
      // - abductors (gluteus medius, upper-outer hip wedge): left[0], right[0]
      // - glutes (gluteus maximus, main cheek): left[1], right[1]
      const left = part.path.left ?? [];
      const right = part.path.right ?? [];
      if (left.length !== 2 || right.length !== 2) {
        throw new Error(`Expected 2 gluteal paths per side, got ${left.length}/${right.length}`);
      }
      parts.push({
        id: 'back-abductors',
        muscle: 'abductors',
        slug: 'gluteal',
        paths: [left[0], right[0]].map((d) => optimizePath(d, 0)),
      });
      parts.push({
        id: 'back-glutes',
        muscle: 'glutes',
        slug: 'gluteal',
        paths: [left[1], right[1]].map((d) => optimizePath(d, 0)),
      });
      continue;
    }

    const muscle = DIRECT_MAP[part.slug] ?? null;
    parts.push({
      id: `back-${part.slug}`,
      muscle,
      slug: part.slug,
      paths: allPaths(part),
    });
  }
  return parts;
}

const art = {
  front: {
    viewBox: '36 84 656 1280',
    outline: optimizePath(wrapperPaths[0], 0),
    parts: buildFrontParts(bodyFront),
  },
  back: {
    viewBox: '756 84 656 1280',
    outline: optimizePath(wrapperPaths[1], 0),
    parts: buildBackParts(bodyBack),
  },
};

const commentedLicense = licenseText
  .split('\n')
  .map((line) => (line.length > 0 ? ` * ${line}` : ' *'))
  .join('\n');

const rawOutput = `/**
 * Anatomical front + back male body SVG paths derived from \`react-native-body-highlighter\`
 * v${pkgJson.version} (https://github.com/HichamELBSI/react-native-body-highlighter,
 * https://www.npmjs.com/package/react-native-body-highlighter).
 *
 * Generated by \`generate-body-art.mjs\` with drift-free integer coordinate rounding (arc radii
 * kept at 1 decimal place), \`obliques\` mapped into \`abdominals\`, teres major grouped with \`lats\`,
 * and sub-path splitting of \`upper-back\` (\`lats\` vs. infraspinatus/teres minor \`middle-back\`)
 * and \`gluteal\` (gluteus medius \`abductors\` vs. gluteus maximus \`glutes\`) to cover all 17
 * Castiron \`MUSCLES\`.
 *
 * Upstream license (MIT):
 *
${commentedLicense}
 */
import type { Muscle } from '@castiron/core/schema';

export interface MuscleArtPart {
  readonly id: string;
  /** Castiron muscle identifier, or \`null\` for regions with no catalog muscle. */
  readonly muscle: Muscle | null;
  /** Upstream \`react-native-body-highlighter\` slug(s). */
  readonly slug: string;
  readonly paths: readonly string[];
}

export interface BodyViewArt {
  readonly viewBox: string;
  readonly outline: string;
  readonly parts: readonly MuscleArtPart[];
}

export const BODY_ART: Readonly<{
  readonly front: BodyViewArt;
  readonly back: BodyViewArt;
}> = ${JSON.stringify(art, null, 2)} as const;
`;

const outPath = path.join(__dirname, 'bodyArt.ts');
const prettierConfig = (await prettier.resolveConfig(outPath)) ?? {};
const formatted = await prettier.format(rawOutput, {
  ...prettierConfig,
  filepath: outPath,
});
fs.writeFileSync(outPath, formatted, 'utf8');
console.log(`Wrote ${outPath} (${String(formatted.length)} bytes)`);
