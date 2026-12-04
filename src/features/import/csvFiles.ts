/**
 * S-14a "Choose CSV file": the system picker + reading the file, behind a small adapter so Jest never loads the native
 * modules (the phone's adapter is expoCsvFiles.ts). The text is parsed by `src/csv` (1B); file-level problems become
 * the S-14a messages ("This doesn't look like an Etsy Orders CSV. Missing column: Order ID.", "This file has no orders.").
 */
import { readEtsyCsv, type CsvKind, type CsvReadFailure, type DepositsRead, type OrderItemsRead, type OrdersRead } from '@/csv';
import { t } from '@/i18n';
import { withLockSuspended } from '@/lock/controller';

import { importTrace, nowMs, traced } from './perfTrace';

export interface PickedFile {
  uri: string;
  name: string | null;
  /** Bytes, when the picker knows it. */
  size: number | null;
}

export interface CsvFileSource {
  /** Opens the system picker; null = the seller cancelled. */
  pick(): Promise<PickedFile | null>;
  readText(uri: string): Promise<string>;
}

/** A month of Etsy orders is a few hundred KB; 20 MB keeps a wrong file from freezing the phone. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type CsvRead = OrderItemsRead | OrdersRead | DepositsRead;

export type ChooseResult =
  | { status: 'cancelled' }
  | { status: 'error'; message: string }
  | { status: 'ok'; fileName: string | null; read: CsvRead };

/** File-level failure of `src/csv` → the S-14a sentence for the chosen kind. */
export function fileErrorMessage(f: CsvReadFailure): string {
  const type = t(`orders:s14a.kinds.${f.kind}`);
  switch (f.error.kind) {
    case 'missingColumn':
      return t('orders:s14a.errors.missingColumn', { type, column: f.error.column ?? '' });
    case 'empty':
      return f.kind === 'deposits' ? t('orders:s14a.errors.noDeposits') : t('orders:s14a.errors.noOrders');
    default:
      return t('orders:s14a.errors.notCsv', { type });
  }
}

/** Resolves after the next frame is drawn (rAF = committed, then a macrotask = painted). */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

/** Reads CSV text as the chosen kind (S-14a card). */
export function readCsvText(kind: CsvKind, text: string): { ok: true; read: CsvRead } | { ok: false; message: string } {
  const r = kind === 'orderItems' ? readEtsyCsv('orderItems', text) : kind === 'orders' ? readEtsyCsv('orders', text) : readEtsyCsv('deposits', text);
  return r.ok ? { ok: true, read: r } : { ok: false, message: fileErrorMessage(r) };
}

/** "Choose CSV file" → picked, read and parsed; never throws (a failure is a message with [Choose another file]). */
export async function chooseCsvFile(source: CsvFileSource, kind: CsvKind): Promise<ChooseResult> {
  let file: PickedFile | null;
  const t0 = nowMs();
  try {
    // The system picker is not leaving the app: App lock stays off while it is open (B-41).
    file = await withLockSuspended(() => source.pick());
    importTrace('pick', { ms: nowMs() - t0 });
  } catch {
    return { status: 'error', message: t('orders:s14a.errors.cantOpen') };
  }
  if (!file) return { status: 'cancelled' };
  if (file.size !== null && file.size > MAX_FILE_BYTES) return { status: 'error', message: t('orders:s14a.errors.tooBig') };
  let text: string;
  try {
    const t1 = nowMs();
    text = await source.readText(file.uri);
    importTrace('read', { ms: nowMs() - t1, chars: text.length });
  } catch {
    return { status: 'error', message: t('orders:s14a.errors.cantOpen') };
  }
  if (text.length > MAX_FILE_BYTES) return { status: 'error', message: t('orders:s14a.errors.tooBig') };
  await nextFrame(); // the spinner gets a frame between reading the file and parsing it
  const r = traced('parse', () => readCsvText(kind, text), (x) => ({ rows: x.ok ? x.read.rowCount : null }));
  return r.ok ? { status: 'ok', fileName: file.name, read: r.read } : { status: 'error', message: r.message };
}
