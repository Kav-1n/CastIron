/**
 * Structured logging (ARCHITECTURE §9.8, ADR-0005 §7): JSON lines of auth events and errors only.
 *
 * Never pass request bodies, IP addresses, usernames, tokens, keys or blobs. Fields are restricted to
 * primitives so a whole object can't be logged by accident. User ids are random UUIDs and may be logged.
 */
export type LogField = string | number | boolean | null;

export interface LogEntry {
  level: 'info' | 'warn' | 'error';
  event: string;
  [field: string]: LogField;
}

export type Logger = (entry: LogEntry) => void;

/** Writes one JSON line per entry to stdout (info) or stderr (warn, error). */
export const consoleLogger: Logger = (entry) => {
  const line = JSON.stringify({ time: new Date().toISOString(), ...entry });
  if (entry.level === 'info') console.log(line);
  else console.error(line);
};
