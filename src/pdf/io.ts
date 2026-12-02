/**
 * What an export needs from the phone, as one small interface so Jest can pass a fake (tests never load expo-print,
 * expo-file-system or expo-sharing). The real one is `exportIO` in ./native.ts (re-exported by `@/pdf`).
 */
export interface ShareType {
  mimeType: string;
  /** iOS Uniform Type Identifier. */
  uti: string;
}

export interface ExportIO {
  /** HTML → PDF in the cache; returns its URI (expo-print picks a random name). */
  printToPdf(html: string): Promise<string>;
  /** Write UTF-8 text as `name` in the export folder (replacing an older file of that name); returns its URI. */
  writeText(name: string, text: string): Promise<string>;
  /** Move a file into the export folder as `name` (so the share sheet shows a real file name); returns the new URI. */
  moveTo(uri: string, name: string): Promise<string>;
  /**
   * Open the system share sheet for one file. Resolves when the sheet closes; it never says whether the file was saved
   * or the sheet cancelled (fact expo-device-bugs-checklist) — callers must not record "exported".
   */
  share(uri: string, type: ShareType, dialogTitle: string): Promise<void>;
  /** Sharing can be missing (web, some emulators). */
  canShare(): Promise<boolean>;
}
