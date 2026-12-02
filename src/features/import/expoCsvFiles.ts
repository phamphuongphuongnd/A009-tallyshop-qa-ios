/**
 * The phone's CsvFileSource: expo-document-picker (copied to the cache so expo-file-system can read it) + `File.text()`.
 * Kept tiny and never imported by tests (they pass a fake source to `chooseCsvFile`).
 * Android often reports .csv as text/comma-separated-values, application/vnd.ms-excel or application/octet-stream, so
 * the picker lists those too; the content check is `src/csv` (missing columns → "This doesn't look like …").
 */
import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';

import type { CsvFileSource } from './csvFiles';

const CSV_TYPES = ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/csv', 'application/vnd.ms-excel', 'application/octet-stream'];

export const expoCsvFiles: CsvFileSource = {
  async pick() {
    const r = await getDocumentAsync({ type: CSV_TYPES, copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets?.length) return null;
    const a = r.assets[0];
    return { uri: a.uri, name: a.name ?? null, size: typeof a.size === 'number' ? a.size : null };
  },
  async readText(uri) {
    const f = new File(uri);
    try {
      return await f.text();
    } finally {
      // The cache copy is not needed once read (it may hold buyer names: never keep it).
      try {
        if (f.exists) f.delete();
      } catch {
        // Already gone.
      }
    }
  },
};
