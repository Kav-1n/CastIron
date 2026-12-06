/**
 * Streaming RFC 4180 CSV parser.
 *
 * Handles quoted fields, escaped quotes (`""`) — including `""` split across chunk boundaries —
 * embedded commas, embedded `\n` / `\r\n` newlines inside quotes, and optional UTF-8 BOM.
 */
import { Readable } from 'node:stream';

export async function* parseCsvRows(
  input: AsyncIterable<Uint8Array | string>,
): AsyncGenerator<string[], void, undefined> {
  const decoder = new TextDecoder('utf-8');
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let afterQuote = false;
  let isFirstChunk = true;

  function* feed(chunkStr: string): Generator<string[], void, undefined> {
    let start = 0;
    if (isFirstChunk && chunkStr.length > 0) {
      isFirstChunk = false;
      if (chunkStr.charCodeAt(0) === 0xfeff) {
        start = 1;
      }
    }

    for (let i = start; i < chunkStr.length; i++) {
      const code = chunkStr.charCodeAt(i);
      if (inQuotes) {
        if (code === 34 /* " */) {
          if (i + 1 < chunkStr.length) {
            if (chunkStr.charCodeAt(i + 1) === 34) {
              field += '"';
              i++;
            } else {
              inQuotes = false;
              afterQuote = false;
            }
          } else {
            // Quote at exact end of chunk: defer deciding escaped "" vs closing quote to next chunk
            inQuotes = false;
            afterQuote = true;
          }
        } else {
          field += chunkStr[i] ?? '';
        }
      } else if (afterQuote) {
        afterQuote = false;
        if (code === 34 /* " */) {
          // Was an escaped "" split across chunk boundary
          field += '"';
          inQuotes = true;
        } else if (code === 44 /* , */) {
          row.push(field);
          field = '';
        } else if (code === 13 /* \r */) {
          // wait for \n
        } else if (code === 10 /* \n */) {
          row.push(field);
          field = '';
          yield row;
          row = [];
        } else {
          field += chunkStr[i] ?? '';
        }
      } else {
        if (code === 34 /* " */ && field.length === 0) {
          inQuotes = true;
        } else if (code === 44 /* , */) {
          row.push(field);
          field = '';
        } else if (code === 13 /* \r */) {
          // ignore CR before LF
        } else if (code === 10 /* \n */) {
          row.push(field);
          field = '';
          // Skip completely blank trailing lines
          if (row.length > 1 || (row[0] ?? '') !== '') {
            yield row;
          }
          row = [];
        } else {
          field += chunkStr[i] ?? '';
        }
      }
    }
  }

  for await (const chunk of input) {
    const str = typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    if (str.length > 0) {
      yield* feed(str);
    }
  }
  const tail = decoder.decode();
  if (tail.length > 0) {
    yield* feed(tail);
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || (row[0] ?? '') !== '') {
      yield row;
    }
  }
}

/** Parses an in-memory CSV string into `{ headers, rows }` objects (for small curation CSVs). */
export async function parseCsvStringRecords(
  csvText: string,
): Promise<{ headers: string[]; records: Record<string, string>[] }> {
  let headers: string[] | null = null;
  const records: Record<string, string>[] = [];
  for await (const row of parseCsvRows(Readable.from([csvText]))) {
    if (headers === null) {
      headers = row.map((h) => h.trim());
      continue;
    }
    const rec: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      const key = headers[i];
      if (key !== undefined && key !== '') {
        rec[key] = row[i] ?? '';
      }
    }
    records.push(rec);
  }
  return { headers: headers ?? [], records };
}
