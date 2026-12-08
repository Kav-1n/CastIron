import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeEan13Y4m } from '../fixtures/nutrition/ean13-y4m';

/**
 * Generates a Chromium fake-camera `.y4m` video file for `gtin` (13-digit EAN-13) into the OS temp directory
 * using B5b-1's `writeEan13Y4m` and returns the launch arguments for `test.use({ launchOptions: { args } })`.
 * Launch options are worker-scoped in Playwright, so callers invoke this at module top level per spec file.
 */
export async function prepareFakeCameraFeed(
  gtin = '0011110109569',
  filename = `q1-${gtin}.y4m`,
): Promise<{ readonly feedPath: string; readonly launchArgs: string[] }> {
  const feedPath = join(tmpdir(), 'castiron-q1-fake-camera', filename);
  await writeEan13Y4m(gtin, feedPath);
  return {
    feedPath,
    launchArgs: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${feedPath}`,
    ],
  };
}
