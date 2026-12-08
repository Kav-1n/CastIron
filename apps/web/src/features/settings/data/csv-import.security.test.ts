import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, deleteDatabase, ensureMeta, getDb, type CastironDb } from '@/db';
import { parseCsv } from './csv';
import { inspectParsedExport } from './jsonImportPreview';
import {
  commitWorkoutCsvImport,
  prepareWorkoutCsvImport,
  type ExerciseResolution,
} from './workoutCsvImport';

let db: CastironDb;

beforeEach(async () => {
  closeDb();
  await deleteDatabase();
  db = getDb();
  await db.open();
  await ensureMeta(db);
});

afterEach(async () => {
  closeDb();
  await deleteDatabase();
});

describe('[SEC-32] [SEC-33] Strong & Hevy CSV parser and preview security bounds', () => {
  it('[SEC-33] handles UTF-8 BOM, CRLF/LF, rejects malformed quoting and oversized CSVs, and caps huge rows and >40-exercise workouts', async () => {
    // 1. Malformed quoting: unclosed quotes, unescaped mid-cell quotes, trailing garbage after closing quote.
    expect(parseCsv('Date,Workout Name\n"2026-12-01,Push')).toEqual({
      ok: false,
      error: 'malformedCsv',
    });
    expect(parseCsv('Date,Workout Name\n2026-12-"01",Push')).toEqual({
      ok: false,
      error: 'malformedCsv',
    });
    expect(parseCsv('Date,Workout Name\n"2026-12-01"junk,Push')).toEqual({
      ok: false,
      error: 'malformedCsv',
    });

    // 2. Oversized byte cap and row cap fail fast without hanging.
    expect(parseCsv('a,b\n1,2', { maxBytes: 4 })).toEqual({ ok: false, error: 'tooLarge' });
    expect(parseCsv('a,b\n1,2\n3,4\n5,6', { maxRows: 2 })).toEqual({
      ok: false,
      error: 'tooManyRows',
    });

    // 3. Strong CSV with UTF-8 BOM, CRLF, embedded commas/newlines, XSS text, and a 20,000-char oversize workout skipped cleanly as 'recordTooLarge' while valid sibling imports!
    const hugeNote = '<script>alert(1)</script>' + 'N'.repeat(20_000);
    const strongCsv =
      '\uFEFFDate,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\r\n' +
      `2026-12-01 09:00:00,"Huge Workout",45m,"Bench Press (Barbell)",1,100,5,0,0,"${hugeNote}","Line 1\r\nLine 2",8.5\r\n` +
      `2026-12-02 09:00:00,"Morning ""Push"", <img src=x onerror=1>",45m,"Bench Press (Barbell)",1,100,5,0,0,"<script>1</script>","Line 1\r\nLine 2",8.5\r\n`;

    const prepStrong = await prepareWorkoutCsvImport(strongCsv, { db });
    expect(prepStrong.ok).toBe(true);
    if (!prepStrong.ok) throw new Error('expected Strong CSV to parse');
    expect(prepStrong.source).toBe('strong');
    expect(prepStrong.workouts).toHaveLength(2);

    const resolutions = new Map<string, ExerciseResolution>();
    for (const ex of prepStrong.exercises) {
      resolutions.set(
        ex.rawName,
        ex.autoMatched
          ? { kind: 'catalogOrExisting', exerciseId: ex.autoMatched.id }
          : { kind: 'createCustom', customName: ex.rawName },
      );
    }
    const committed = await commitWorkoutCsvImport(prepStrong.workouts, resolutions, db);
    expect(committed.importedWorkouts).toBe(1);
    expect(committed.importedSets).toBe(1);
    expect(committed.skippedWorkouts).toEqual([
      { title: 'Huge Workout', day: '2026-12-01', reason: 'recordTooLarge' },
    ]);

    // 4. Hevy CSV with 41 distinct exercises in one workout is skipped with reason 'over40Exercises' while valid workout imports!
    const hevyHeader =
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\n';
    const over40Rows = Array.from(
      { length: 41 },
      (_, idx) =>
        `"Too Many","1 Dec 2026, 10:00","1 Dec 2026, 11:00","","Ex ${String(idx + 1)}","","",0,normal,50,8,,,8`,
    ).join('\n');
    const validHevyRow = `"Valid Hevy","2 Dec 2026, 10:00","2 Dec 2026, 10:45","","Squat","","",0,normal,120,5,,,8`;

    const prepHevy = await prepareWorkoutCsvImport(
      `${hevyHeader}${over40Rows}\n${validHevyRow}\n`,
      {
        db,
      },
    );
    expect(prepHevy.ok).toBe(true);
    if (!prepHevy.ok) throw new Error('expected Hevy CSV to parse');
    expect(prepHevy.source).toBe('hevy');

    const hevyResolutions = new Map<string, ExerciseResolution>();
    for (const ex of prepHevy.exercises) {
      hevyResolutions.set(ex.rawName, { kind: 'createCustom', customName: ex.rawName });
    }
    const hevyCommitted = await commitWorkoutCsvImport(prepHevy.workouts, hevyResolutions, db);
    expect(hevyCommitted.importedWorkouts).toBe(1);
    expect(hevyCommitted.skippedWorkouts).toEqual([
      { title: 'Too Many', day: '2026-12-01', reason: 'over40Exercises' },
    ]);
  });

  it('[SEC-32] inspectParsedExport rejects custom __proto__ objects via isPlainObject and ignores constructor/prototype keys without polluting Object.prototype', () => {
    const withProto = JSON.parse(
      '{"format":"castiron-export","version":1,"__proto__":{"p":1},"tables":{"__proto__":{"p":2},"waterLogs":[{}]}}',
    ) as unknown;
    expect(inspectParsedExport(withProto).ok).toBe(false);
    expect(({} as Record<string, unknown>)['p']).toBeUndefined();

    const withCtor = JSON.parse(
      '{"format":"castiron-export","version":1,"tables":{"constructor":[{"x":1}],"prototype":[{"y":1}],"waterLogs":[{}]}}',
    ) as unknown;
    const res = inspectParsedExport(withCtor);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.totalRecords).toBe(3);
    expect(({} as Record<string, unknown>)['x']).toBeUndefined();
    expect(({} as Record<string, unknown>)['y']).toBeUndefined();
  });
});
