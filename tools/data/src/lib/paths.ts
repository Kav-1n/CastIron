import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));

/** `tools/data` directory. */
export const DATA_ROOT = path.resolve(LIB_DIR, '../..');
/** Repository root directory. */
export const REPO_ROOT = path.resolve(DATA_ROOT, '../..');

export const SOURCES_JSON_PATH = path.join(DATA_ROOT, 'sources.json');
export const CACHE_DIR = path.join(DATA_ROOT, '.cache');
export const STAGING_DIR = path.join(CACHE_DIR, 'staging');
export const REPORTS_DIR = path.join(DATA_ROOT, 'reports');
export const FIXTURES_DIR = path.join(DATA_ROOT, 'fixtures');
export const CURATION_DIR = path.join(DATA_ROOT, 'curation');
export const ALIASES_CSV_PATH = path.join(DATA_ROOT, 'aliases.csv');
export const PUBLIC_DATA_DIR = path.join(REPO_ROOT, 'apps/web/public/data');
export const WEB_DIST_DIR = path.join(REPO_ROOT, 'apps/web/dist');
