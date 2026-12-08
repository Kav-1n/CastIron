import type { Page } from '@playwright/test';

/**
 * K59: reads the diary as the app has STORED it (IndexedDB database `castiron`, store `diaryEntries`), so a test can
 * wait for a write to be committed before it leaves the page.
 *
 * Why: the toast's Undo is fire-and-forget (`undo().catch(reportFailure)`), so a click returns before the Dexie
 * transaction commits. A `page.goto` or `page.reload` straight after it can unload the page first and lose the
 * write; nothing on screen tells the test it happened. Poll this, never sleep:
 *
 * ```ts
 * await pressUndo(page);
 * await expect.poll(() => liveDiaryEntryNames(page)).toEqual([]);
 * await page.goto(...); // now safe
 * ```
 *
 * Removed entries are tombstones (`deleted: true`), so only rows without that flag count as live. The page must be
 * on the app's origin and must have opened the database already (it never creates it).
 */
export async function liveDiaryEntryNames(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const known = await indexedDB.databases();
    if (!known.some((info) => info.name === 'castiron')) return [];
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('castiron');
      request.onsuccess = () => {
        resolve(request.result);
      };
      request.onerror = () => {
        reject(new Error('cannot open castiron'));
      };
    });
    try {
      if (!db.objectStoreNames.contains('diaryEntries')) return [];
      const rows = await new Promise<{ name: string; deleted?: boolean }[]>((resolve, reject) => {
        const request = db
          .transaction('diaryEntries', 'readonly')
          .objectStore('diaryEntries')
          .getAll();
        request.onsuccess = () => {
          resolve(request.result as { name: string; deleted?: boolean }[]);
        };
        request.onerror = () => {
          reject(new Error('cannot read diaryEntries'));
        };
      });
      return rows.filter((row) => row.deleted !== true).map((row) => row.name);
    } finally {
      db.close();
    }
  });
}
