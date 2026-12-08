import { strFromU8, unzipSync } from 'fflate';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { MAX_RECORD_BYTES } from '@castiron/core/schema';
import {
  countLive,
  deleteDatabase,
  ensureMeta,
  exportData,
  importData,
  listAll,
  openDb,
  put,
  putPhoto,
  type PhotoRow,
} from '@/db';
import { pendingLogEntries, resetLog } from '@/lib/log';
import { URL_REVOKE_DELAY_MS, saveDownloadFile } from '../download';
import { parseCsv } from './csv';
import {
  JSON_INVALID_FILE_COPY,
  JSON_TOO_LARGE_COPY,
  JSON_TOO_MANY_RECORDS_COPY,
  JSON_UNSUPPORTED_VERSION_COPY,
  formatImportFailuresText,
  inspectParsedExport,
  prepareJsonImportFile,
} from './jsonImportPreview';
import { buildPhotoZipEntryName, exportPhotosZip } from './photoZip';
import {
  commitWorkoutCsvImport,
  detectWorkoutCsvSource,
  parseDurationMs,
  prepareWorkoutCsvImport,
  type ExerciseResolution,
} from './workoutCsvImport';

describe('features/settings/download and data portability', () => {
  afterEach(() => {
    resetLog();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('[DP-1] uses Web Share when supported (treating AbortError as cancelled) and revokes anchor blob URLs at 60 s', async () => {
    const file = new File(['hello'], 'backup.json', { type: 'application/json' });

    // 1. Web Share path + AbortError cancellation
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareMock });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShareMock });

    expect(await saveDownloadFile(file)).toBe('shared');
    expect(shareMock).toHaveBeenCalledWith({ files: [file] });

    const abortErr = new DOMException('User cancelled', 'AbortError');
    shareMock.mockRejectedValueOnce(abortErr);
    const clickBeforeFallback = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    expect(await saveDownloadFile(file)).toBe('cancelled');
    expect(clickBeforeFallback).not.toHaveBeenCalled();
    clickBeforeFallback.mockRestore();

    // 1b. Non-abort share rejection (e.g. NotAllowedError after transient activation expired)
    // falls back cleanly to <a download> without throwing.
    vi.useFakeTimers();
    const createUrlFallback = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fallback-zip');
    const revokeUrlFallback = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickFallback = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    shareMock.mockRejectedValueOnce(
      new DOMException('Transient activation expired', 'NotAllowedError'),
    );
    expect(await saveDownloadFile(file)).toBe('downloaded');
    expect(createUrlFallback).toHaveBeenCalledWith(file);
    expect(clickFallback).toHaveBeenCalledTimes(1);
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        area: 'settings',
        code: 'download.shareFallback',
        data: { error: 'NotAllowedError' },
      }),
    );
    vi.advanceTimersByTime(URL_REVOKE_DELAY_MS);
    expect(revokeUrlFallback).toHaveBeenCalledWith('blob:fallback-zip');
    createUrlFallback.mockRestore();
    revokeUrlFallback.mockRestore();
    clickFallback.mockRestore();

    // 2. <a download> fallback when canShare is false + 60,000 ms URL.revokeObjectURL
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-export');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    expect(await saveDownloadFile(file)).toBe('downloaded');
    expect(createUrlSpy).toHaveBeenCalledWith(file);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(URL_REVOKE_DELAY_MS - 1);
    expect(revokeUrlSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:test-export');
  });

  it('[DP-3] parses RFC 4180 CSVs (BOM, CRLF, quotes, embedded newlines) and enforces byte and row caps', () => {
    const csv =
      '\uFEFFDate,Workout Name,Notes\r\n2026-12-01,"Upper ""A""",Plain\r\n2026-12-02,"Pull,\nHeavy","Line 1\r\nLine 2"\r\n';
    const parsed = parseCsv(csv);
    expect(parsed).toEqual({
      ok: true,
      headers: ['Date', 'Workout Name', 'Notes'],
      rows: [
        ['2026-12-01', 'Upper "A"', 'Plain'],
        ['2026-12-02', 'Pull,\nHeavy', 'Line 1\r\nLine 2'],
      ],
    });

    expect(parseCsv('a,b\n"unclosed,1')).toEqual({ ok: false, error: 'malformedCsv' });
    expect(parseCsv('a,b\n1,2\n3,4\n5,6', { maxRows: 2 })).toEqual({
      ok: false,
      error: 'tooManyRows',
    });
    expect(parseCsv('a'.repeat(128), { maxBytes: 64 })).toEqual({
      ok: false,
      error: 'tooLarge',
    });

    expect(
      detectWorkoutCsvSource([
        'Date',
        'Workout Name',
        'Duration',
        'Exercise Name',
        'Set Order',
        'Weight',
        'Reps',
      ]),
    ).toBe('strong');
    expect(
      detectWorkoutCsvSource([
        'title',
        'start_time',
        'end_time',
        'exercise_title',
        'set_index',
        'weight_kg',
        'reps',
      ]),
    ).toBe('hevy');
    expect(parseDurationMs('1h 15m')).toBe(4_500_000);
    expect(parseDurationMs('00:45:00')).toBe(2_700_000);
  });

  it('[DP-1] validates photo ZIP entry names against traversal and round-trips JPEG bytes + photos.json via unzipSync', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);

    const validId = '11111111-1111-4111-8111-111111111111';
    expect(buildPhotoZipEntryName({ id: validId, day: '2026-12-06', pose: 'front' })).toBe(
      `photos/2026-12-06_front_${validId}.jpg`,
    );
    expect(buildPhotoZipEntryName({ id: '../evil', day: '2026-12-06', pose: 'front' })).toBeNull();
    expect(
      buildPhotoZipEntryName({ id: validId, day: '../../etc/passwd', pose: 'front' }),
    ).toBeNull();
    expect(
      buildPhotoZipEntryName({
        id: validId,
        day: '2026-12-06',
        pose: ' evil' as PhotoRow['pose'],
      }),
    ).toBeNull();

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 0xff, 0xd9]);
    // jsdom's Blob cannot be structured-cloned into fake-indexeddb (see db/local-stores.test.ts).
    const fakeJpegBlob = jpegBytes as unknown as Blob;
    await putPhoto(
      {
        id: validId,
        day: '2026-12-06',
        takenAt: 1_765_000_000_000,
        pose: 'front',
        blob: fakeJpegBlob,
        thumb: fakeJpegBlob,
        width: 1080,
        height: 1440,
      },
      db,
    );
    // Inject a corrupted photo row directly into Dexie to prove invalid fields are skipped and logged.
    await db.photos.put({
      id: '../bad-id',
      day: '2026-12-06',
      takenAt: 1_765_000_000_001,
      pose: 'side',
      blob: fakeJpegBlob,
      thumb: fakeJpegBlob,
      width: 100,
      height: 100,
    });

    const zipRes = await exportPhotosZip({
      now: new Date('2026-12-07T12:00:00Z'),
      db,
    });
    expect(zipRes.file.name).toBe('castiron-photos-2026-12-07.zip');
    expect(zipRes.exportedCount).toBe(1);
    expect(zipRes.skippedCount).toBe(1);
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        area: 'transfer',
        code: 'export.photoSkipped',
      }),
    );

    const unzipped = unzipSync(new Uint8Array(await zipRes.file.arrayBuffer()));
    const photoKey = `photos/2026-12-06_front_${validId}.jpg`;
    expect(Object.keys(unzipped).sort()).toEqual(['photos.json', photoKey]);
    expect(Array.from(unzipped[photoKey] ?? [])).toEqual(Array.from(jpegBytes));

    const manifest = JSON.parse(
      strFromU8(unzipped['photos.json'] ?? new Uint8Array()),
    ) as unknown[];
    expect(manifest).toEqual([
      {
        id: validId,
        day: '2026-12-06',
        takenAt: 1_765_000_000_000,
        pose: 'front',
        width: 1080,
        height: 1440,
      },
    ]);
  });

  it('[DP-1][DP-2] round-trips JSON export -> empty DB import, reports Nothing new on re-import, skips invalid/oversized/cross-table rows with empty outbox, and enforces 100 MB & 250k caps', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    let db = await openDb();
    await ensureMeta(db);

    // Seed a signed-in identity so outbox assertions verify nothing bad enters the outbox.
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '22222222-2222-4222-8222-222222222222',
        username: 'lifter',
        dekGen: 1,
        deviceName: 'Test',
        signedIn: true,
      },
    });

    const waterId = '33333333-3333-4333-8333-333333333333';
    const bodyId = '44444444-4444-4444-8444-444444444444';
    await put(
      'waterLogs',
      {
        id: waterId,
        day: '2026-12-06',
        loggedAt: 1_765_000_000_000,
        amount: { value: 500, unit: 'ml' },
      },
      db,
    );
    await put(
      'bodyMetrics',
      {
        id: bodyId,
        day: '2026-12-06',
        loggedAt: 1_765_000_001_000,
        kind: 'weight',
        measure: { value: 80.5, unit: 'kg' },
        excludeFromTrend: false,
        note: 'Morning',
      },
      db,
    );

    const exported = await exportData({ appVersion: '0.1.0' }, db);

    // Wipe DB and import into a fresh empty DB: reproduces every live record.
    await deleteDatabase();
    db = await openDb();
    await ensureMeta(db);

    const preview = inspectParsedExport(JSON.parse(exported.text));
    expect(preview.ok).toBe(true);
    if (preview.ok) {
      expect(preview.summaryText).toContain('1 weigh-in');
      expect(preview.summaryText).toContain('1 water log');
    }

    const firstReport = await importData(JSON.parse(exported.text), db);
    expect(firstReport.ok).toBe(true);
    expect(firstReport.imported).toBe(2);
    expect(firstReport.failedTotal).toBe(0);
    expect(await countLive('waterLogs', db)).toBe(1);
    expect(await countLive('bodyMetrics', db)).toBe(1);

    // Second import of identical file changes nothing ("Nothing new to import").
    const secondReport = await importData(JSON.parse(exported.text), db);
    expect(secondReport.ok).toBe(true);
    expect(secondReport.imported).toBe(0);
    expect(secondReport.failedTotal).toBe(0);

    // One bad record + one valid new record: bad reported, good imported.
    const parsedMut = JSON.parse(exported.text) as {
      tables: Record<string, Record<string, unknown>[]>;
    };
    const origWater = parsedMut.tables['waterLogs']?.[0] ?? {};
    const extraWaterId = '55555555-5555-4555-8555-555555555555';
    parsedMut.tables['waterLogs'] = [
      { ...origWater, id: extraWaterId, amount: { value: 750, unit: 'ml' } },
      { id: 'not-a-uuid', day: 'bad-day' },
    ];
    const mixedReport = await importData(parsedMut, db);
    expect(mixedReport.ok).toBe(true);
    expect(mixedReport.imported).toBe(1);
    expect(mixedReport.failedTotal).toBe(1);
    expect(formatImportFailuresText(mixedReport.failed)).toContain('waterLogs[1]');

    // Oversized record (> MAX_RECORD_BYTES) and cross-table duplicate ID: rejected with nothing in outbox.
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '22222222-2222-4222-8222-222222222222',
        username: 'lifter',
        dekGen: 1,
        deviceName: 'Test',
        signedIn: true,
      },
    });
    await db.outbox.clear();

    const badSecurityExport = JSON.parse(exported.text) as {
      tables: Record<string, Record<string, unknown>[]>;
    };
    for (const k of Object.keys(badSecurityExport.tables)) {
      badSecurityExport.tables[k] = [];
    }
    const oversizedId = '66666666-6666-4666-8666-666666666666';
    badSecurityExport.tables['waterLogs'] = [
      // Cross-table clash: bodyId already lives in bodyMetrics on this device!
      { ...origWater, id: bodyId },
      // Oversized unknown extra field pushing canonical JSON past MAX_RECORD_BYTES (40,960 B)
      { ...origWater, id: oversizedId, hugeExtra: 'x'.repeat(MAX_RECORD_BYTES + 500) },
    ];
    const secReport = await importData(badSecurityExport, db);
    expect(secReport.ok).toBe(true);
    expect(secReport.imported).toBe(0);
    expect(secReport.failedTotal).toBe(2);
    expect(await db.outbox.count()).toBe(0);

    // 250,000 record cap, version 2, invalid JSON, and > 100 MB unread refusal.
    const over250k = {
      format: 'castiron-export',
      version: 1,
      tables: { waterLogs: new Array(250_001).fill(null) },
    };
    expect(inspectParsedExport(over250k)).toEqual({
      ok: false,
      message: JSON_TOO_MANY_RECORDS_COPY,
    });
    expect(inspectParsedExport({ format: 'castiron-export', version: 2, tables: {} })).toEqual({
      ok: false,
      message: JSON_UNSUPPORTED_VERSION_COPY,
    });
    expect(inspectParsedExport({ hello: 'world' })).toEqual({
      ok: false,
      message: JSON_INVALID_FILE_COPY,
    });

    const textSpy = vi.fn();
    const fakeHugeFile = { size: 100 * 1024 * 1024 + 1, text: textSpy } as unknown as File;
    expect(await prepareJsonImportFile(fakeHugeFile)).toEqual({
      ok: false,
      message: JSON_TOO_LARGE_COPY,
    });
    expect(textSpy).not.toHaveBeenCalled();
  });

  it('[DP-3] imports Strong CSV workouts, creates custom exercises, skips >40-exercise workouts, and Undo removes everything', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);

    const strongCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
      '2026-12-01 18:00:00,Push Session,45m,Viking Landmine Press,1,60,8,,,"Smooth","Good session",8.5',
      '2026-12-01 18:00:00,Push Session,45m,Viking Landmine Press,2,62.5,8,,,,"",9',
    ].join('\r\n');

    const prepared = await prepareWorkoutCsvImport(strongCsv);
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.source).toBe('strong');
    expect(prepared.workouts).toHaveLength(1);

    const resolutions = new Map<string, ExerciseResolution>([
      ['Viking Landmine Press', { kind: 'createCustom', customName: 'Viking Landmine Press' }],
    ]);

    // Also include a synthetic workout with 41 distinct exercise slots to verify the >40-slot skip guard.
    const fortyOneSets = Array.from({ length: 41 }, (_, idx) => ({
      rawExerciseName: `Slot Exercise ${String(idx)}`,
      supersetGroup: null,
      exerciseNotes: '',
      kind: 'working' as const,
      weight: { value: 20, unit: 'kg' as const },
      reps: 10,
      rpe: null,
      durationSec: null,
      distance: null,
      note: '',
    }));
    for (let idx = 0; idx < 41; idx += 1) {
      resolutions.set(`Slot Exercise ${String(idx)}`, {
        kind: 'catalogOrExisting',
        exerciseId: `fx:Ex_${String(idx)}` as never,
      });
    }

    const commitRes = await commitWorkoutCsvImport(
      [
        ...prepared.workouts,
        {
          key: 'huge',
          title: 'Too Many Exercises',
          day: '2026-12-02',
          startedAt: 1_765_100_000_000,
          endedAt: 1_765_100_060_000,
          notes: '',
          sets: fortyOneSets,
        },
      ],
      resolutions,
      db,
    );

    expect(commitRes.importedWorkouts).toBe(1);
    expect(commitRes.importedSets).toBe(2);
    expect(commitRes.createdCustomExercises).toBe(1);
    expect(commitRes.skippedWorkouts).toEqual([
      { title: 'Too Many Exercises', day: '2026-12-02', reason: 'over40Exercises' },
    ]);
    expect(await listAll('workouts', db)).toHaveLength(1);
    expect(await listAll('sets', db)).toHaveLength(2);
    expect(await listAll('customExercises', db)).toHaveLength(1);

    // Undo removes every created workout, set, and custom exercise.
    await commitRes.undo();
    expect(await listAll('workouts', db)).toHaveLength(0);
    expect(await listAll('sets', db)).toHaveLength(0);
    expect(await listAll('customExercises', db)).toHaveLength(0);

    // Also verify Hevy CSV parsing (with decimal-comma weight/distance) + duplicate skip by default
    const hevyCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      'Upper Day,"06 Dec 2026, 10:00","06 Dec 2026, 11:00","Morning",Bench Press (Barbell),A,"Paused",0,warmup,"82,5",10,"1,25",60,7',
      'Upper Day,"06 Dec 2026, 10:00","06 Dec 2026, 11:00","Morning",Bench Press (Barbell),A,"Paused",1,normal,85,8,,,8.5',
    ].join('\n');
    const hevyPrepared = await prepareWorkoutCsvImport(hevyCsv, { db });
    expect(hevyPrepared.ok).toBe(true);
    if (hevyPrepared.ok) {
      expect(hevyPrepared.source).toBe('hevy');
      expect(hevyPrepared.duplicateCount).toBe(0);
      expect(hevyPrepared.workouts[0]?.sets).toHaveLength(2);
      expect(hevyPrepared.workouts[0]?.sets[0]?.weight).toEqual({ value: 82.5, unit: 'kg' });
      expect(hevyPrepared.workouts[0]?.sets[0]?.distance).toEqual({ value: 1.25, unit: 'km' });

      // Store Upper Day, then re-prepare a CSV containing Upper Day (same start minute + name) plus a second workout.
      const hevyResolutions = new Map<string, ExerciseResolution>([
        [
          'Bench Press (Barbell)',
          { kind: 'catalogOrExisting', exerciseId: 'fx:Barbell_Bench_Press' },
        ],
      ]);
      await commitWorkoutCsvImport(hevyPrepared.workouts, hevyResolutions, db);
      const mixedHevyCsv = [
        hevyCsv,
        'Lower Day,"07 Dec 2026, 09:15","07 Dec 2026, 10:00","",Bench Press (Barbell),,"",0,normal,"90,5",5,,,8',
      ].join('\n');
      const deduped = await prepareWorkoutCsvImport(mixedHevyCsv, { db });
      expect(deduped.ok).toBe(true);
      if (deduped.ok) {
        expect(deduped.duplicateCount).toBe(1);
        expect(deduped.workouts.map((w) => w.title)).toEqual(['Lower Day']);
        expect(deduped.workouts[0]?.sets[0]?.weight).toEqual({ value: 90.5, unit: 'kg' });
      }
    }

    const smallJsonFile = new File(
      [JSON.stringify({ format: 'castiron-export', version: 1, tables: { waterLogs: [] } })],
      'small.json',
      { type: 'application/json' },
    );
    const smallPrepared = await prepareJsonImportFile(smallJsonFile);
    expect(smallPrepared.ok).toBe(true);
  });
});
