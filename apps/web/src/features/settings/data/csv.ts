/**
 * Pure RFC 4180 CSV parser (`B8.md` deliverable 8, PRD DP-3).
 *
 * Handles UTF-8 BOM (`\uFEFF`), CRLF and LF line endings, double-quoted fields, escaped quotes
 * (`""`), embedded commas and embedded newlines, while enforcing the 25 MB byte cap and 100,000
 * data-row cap.
 */

export const CSV_MAX_BYTES = 25 * 1024 * 1024;
export const CSV_MAX_ROWS = 100_000;

export type CsvParseError = 'tooLarge' | 'tooManyRows' | 'empty' | 'malformedCsv';

export type CsvParseResult =
  | {
      readonly ok: true;
      readonly headers: readonly string[];
      readonly rows: readonly (readonly string[])[];
    }
  | {
      readonly ok: false;
      readonly error: CsvParseError;
    };

export function parseCsv(
  rawText: string,
  options?: { readonly maxBytes?: number; readonly maxRows?: number },
): CsvParseResult {
  const maxBytes = options?.maxBytes ?? CSV_MAX_BYTES;
  const maxRows = options?.maxRows ?? CSV_MAX_ROWS;

  // Fast UTF-16 length check before allocating encoded bytes, then exact UTF-8 byte check.
  if (rawText.length > maxBytes) {
    return { ok: false, error: 'tooLarge' };
  }
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength > maxBytes) {
    return { ok: false, error: 'tooLarge' };
  }

  const text = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
  if (text.trim().length === 0) {
    return { ok: false, error: 'empty' };
  }

  const parsedRecords: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let cellStartedQuoted = false;
  let afterClosingQuote = false;

  const len = text.length;
  for (let i = 0; i < len; i += 1) {
    const ch = text[i] ?? '';

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
          afterClosingQuote = true;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (afterClosingQuote) {
      if (ch === ',') {
        currentRow.push(currentCell);
        currentCell = '';
        cellStartedQuoted = false;
        afterClosingQuote = false;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && i + 1 < len && text[i + 1] === '\n') {
          i += 1;
        }
        currentRow.push(currentCell);
        parsedRecords.push(currentRow);
        if (parsedRecords.length - 1 > maxRows) {
          return { ok: false, error: 'tooManyRows' };
        }
        currentRow = [];
        currentCell = '';
        cellStartedQuoted = false;
        afterClosingQuote = false;
        continue;
      }
      // Allow trailing horizontal whitespace right after a closing quote only when followed by delimiter/EOF;
      // any other character after a closing quote is malformed RFC 4180.
      if (ch === ' ' || ch === '\t') {
        continue;
      }
      return { ok: false, error: 'malformedCsv' };
    }

    if (ch === '"') {
      if (currentCell.length === 0 && !cellStartedQuoted) {
        inQuotes = true;
        cellStartedQuoted = true;
        continue;
      }
      return { ok: false, error: 'malformedCsv' };
    }

    if (ch === ',') {
      currentRow.push(currentCell);
      currentCell = '';
      cellStartedQuoted = false;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && i + 1 < len && text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell);
      // Skip completely blank lines (single empty cell).
      if (!(currentRow.length === 1 && currentRow[0] === '')) {
        parsedRecords.push(currentRow);
        if (parsedRecords.length - 1 > maxRows) {
          return { ok: false, error: 'tooManyRows' };
        }
      }
      currentRow = [];
      currentCell = '';
      cellStartedQuoted = false;
      continue;
    }

    currentCell += ch;
  }

  if (inQuotes) {
    return { ok: false, error: 'malformedCsv' };
  }

  if (currentCell.length > 0 || currentRow.length > 0 || cellStartedQuoted) {
    currentRow.push(currentCell);
    parsedRecords.push(currentRow);
    if (parsedRecords.length - 1 > maxRows) {
      return { ok: false, error: 'tooManyRows' };
    }
  }

  if (parsedRecords.length === 0) {
    return { ok: false, error: 'empty' };
  }

  const headers = parsedRecords[0] ?? [];
  const rows = parsedRecords.slice(1);
  return { ok: true, headers, rows };
}
