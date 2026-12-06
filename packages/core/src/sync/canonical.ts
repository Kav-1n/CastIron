/**
 * Canonical JSON (ARCHITECTURE §4.6): object keys sorted by UTF-16 code unit, no whitespace, numbers in
 * JavaScript's shortest round-trip form, `-0` written as `0`. Equal JSON values always give the same string, so
 * merge can compare values and break HLC ties with it, and the write path can measure a record's size.
 */

/** A value that canonical JSON can't represent, with the path to it (for example `$.exercises[2].load`). */
export class CanonicalJsonError extends TypeError {
  override readonly name = 'CanonicalJsonError';
  readonly path: string;

  constructor(path: string, reason: string) {
    super(`Not canonical JSON at ${path}: ${reason}`);
    this.path = path;
  }
}

function isPlainObject(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function keyPath(path: string, key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

/** Code-unit order, which is what `<` on strings does (not `localeCompare`). */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function write(value: unknown, path: string, stack: Set<object>, out: string[]): void {
  switch (typeof value) {
    case 'string':
      out.push(JSON.stringify(value));
      return;
    case 'boolean':
      out.push(value ? 'true' : 'false');
      return;
    case 'number':
      if (!Number.isFinite(value))
        throw new CanonicalJsonError(path, `${String(value)} is not finite`);
      // JSON.stringify writes the shortest round-trip form and writes -0 as 0.
      out.push(JSON.stringify(value));
      return;
    case 'object':
      break;
    default:
      throw new CanonicalJsonError(path, `a ${typeof value} is not a JSON value`);
  }
  if (value === null) {
    out.push('null');
    return;
  }
  if (stack.has(value)) throw new CanonicalJsonError(path, 'circular reference');
  stack.add(value);
  if (Array.isArray(value)) {
    out.push('[');
    for (let i = 0; i < value.length; i++) {
      if (!Object.hasOwn(value, i))
        throw new CanonicalJsonError(`${path}[${String(i)}]`, 'sparse array');
      if (i > 0) out.push(',');
      write(value[i], `${path}[${String(i)}]`, stack, out);
    }
    out.push(']');
  } else {
    if (!isPlainObject(value)) {
      throw new CanonicalJsonError(path, 'only plain objects and arrays are allowed');
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new CanonicalJsonError(path, 'symbol keys are not allowed');
    }
    const record = value as Record<string, unknown>;
    out.push('{');
    let first = true;
    for (const key of Object.keys(record).sort(byCodeUnit)) {
      if (!first) out.push(',');
      first = false;
      out.push(JSON.stringify(key), ':');
      write(record[key], keyPath(path, key), stack, out);
    }
    out.push('}');
  }
  stack.delete(value);
}

/**
 * Serializes a JSON value canonically. Throws {@link CanonicalJsonError} for anything that is not plain JSON:
 * `undefined`, functions, symbols, bigints, non-finite numbers, class instances (`Date`, `Map`, …), symbol keys,
 * sparse arrays and cycles.
 */
export function canonicalJson(value: unknown): string {
  const out: string[] = [];
  write(value, '$', new Set(), out);
  return out.join('');
}

/** The UTF-8 byte length of a string. A lone surrogate counts as the 3-byte replacement character. */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

/** The UTF-8 byte length of a value's canonical JSON: the size `MAX_RECORD_BYTES` limits (§4.1). */
export function canonicalByteLength(value: unknown): number {
  return utf8ByteLength(canonicalJson(value));
}
