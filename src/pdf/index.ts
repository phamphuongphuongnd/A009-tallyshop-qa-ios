/**
 * PDF + export helpers (2D): `pdfShell` / `escapeHtml` (print-safe page frame), formatters, and `exportIO` — the phone
 * adapter (expo-print / expo-file-system / expo-sharing). Jest imports ./shell, ./format, ./io directly and fakes ExportIO.
 */
export * from './format';
export * from './shell';
export type { ExportIO, ShareType } from './io';
export { exportIO } from './native';
