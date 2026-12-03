/**
 * The phone's ExportIO: expo-print (HTML → PDF), expo-file-system (cache/exports/<name>), the share sheet (src/files/shareFile.ts).
 * Kept tiny so Jest never loads it (tests pass a fake ExportIO).
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { shareLocalFile } from '@/files/shareFile';
import { phoneSharePorts } from '@/files/sharePorts';

import type { ExportIO } from './io';

/** Exports live in the cache: the OS may clear them; nothing in the app points at them after the share sheet. */
const EXPORT_DIR = 'exports';

function target(name: string): File {
  const dir = new Directory(Paths.cache, EXPORT_DIR);
  dir.create({ idempotent: true, intermediates: true });
  const f = new File(dir, name);
  if (f.exists) f.delete();
  return f;
}

export const exportIO: ExportIO = {
  async printToPdf(html) {
    // US Letter (612 × 792 pt) — US sellers; margins come from the page's @page rule.
    const { uri } = await Print.printToFileAsync({ html, width: 612, height: 792 });
    return uri;
  },
  async writeText(name, text) {
    const f = target(name);
    f.create();
    await f.write(text);
    return f.uri;
  },
  async moveTo(uri, name) {
    const dest = target(name);
    await new File(uri).move(dest);
    return dest.uri;
  },
  async share(uri, type, dialogTitle) {
    // iOS: own share sheet that settles when an iPad popover is tapped away (B-111, src/files/shareFile.ts).
    await shareLocalFile(phoneSharePorts, uri, { mimeType: type.mimeType, uti: type.uti, dialogTitle });
  },
  canShare: () => phoneSharePorts.available(),
};
