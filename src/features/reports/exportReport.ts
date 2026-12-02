/**
 * S-21 "Export": write the one file of the chosen format, then open the share sheet once. `io` is `exportIO` from
 * `@/pdf` on the phone, a fake in Jest. The share sheet never reports saved vs cancelled: the screen must not show
 * "Exported" as a fact.
 */
import { t } from '@/i18n';
import type { ExportIO } from '@/pdf/io';

import { CSV_TYPE, PDF_TYPE, reportFileName, reportHtml, reportItemsCsv, reportSummaryCsv, type ReportFile } from './reportFiles';
import type { ReportFormat, ReportView } from './reportView';

export interface ExportedFile extends ReportFile {
  uri: string;
}

export class ShareUnavailableError extends Error {
  constructor() {
    super('share_unavailable');
    this.name = 'ShareUnavailableError';
  }
}

/** The file on disk with its final name. */
export async function writeReportFile(io: ExportIO, view: ReportView, format: ReportFormat, today: string): Promise<ExportedFile> {
  const name = reportFileName(view, format);
  if (format === 'pdf') {
    const tmp = await io.printToPdf(reportHtml(view, today));
    return { name, uri: await io.moveTo(tmp, name), ...PDF_TYPE };
  }
  const text = format === 'csvOrders' ? reportItemsCsv(view) : reportSummaryCsv(view);
  return { name, uri: await io.writeText(name, text), ...CSV_TYPE };
}

/** Write + share. Throws ShareUnavailableError when the device has no share sheet (nothing is written then). */
export async function exportReport(io: ExportIO, view: ReportView, format: ReportFormat, today: string): Promise<ExportedFile> {
  if (!(await io.canShare())) throw new ShareUnavailableError();
  const file = await writeReportFile(io, view, format, today);
  await io.share(file.uri, { mimeType: file.mimeType, uti: file.uti }, t('payouts:s21.shareTitle'));
  return file;
}
