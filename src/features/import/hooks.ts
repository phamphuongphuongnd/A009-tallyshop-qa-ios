/**
 * S-14 across its four routes (/import, /import/preview, /import/match, /import/done): one import session kept outside
 * React (the parsed file must survive moving between screens), read with `useImportSession()`. The actions do the I/O
 * and return where to go next; the screens navigate. Tests drive the pure parts (csvFiles, importPreview, importRun,
 * importFlow) with a test database and a fake file source.
 */
import { useSyncExternalStore } from 'react';

import type { CsvKind } from '@/csv';
import { db } from '@/db/client';
import { listImports } from '@/db/repos/entries';
import type { AppDb } from '@/db/types';
import { useLive } from '@/db/useLive';
import { nowLocalIso, todayIso } from '@/features/orders/format';

import { chooseCsvFile, nextFrame, type CsvFileSource } from './csvFiles';
import { importTrace, lastWrite, nowMs, traced } from './perfTrace';
import { expoCsvFiles } from './expoCsvFiles';
import { importFlowReducer, initialImportFlow, nextAfterPreview, type ImportFlowAction, type ImportFlowState } from './importFlow';
import { buildImportPreview, type MatchChoice } from './importPreview';
import { runImport } from './importRun';

let state: ImportFlowState = initialImportFlow({ shopId: null });
const listeners = new Set<() => void>();
// A second tap while picking / importing is ignored (set synchronously, before any re-render).
let working = false;

function dispatch(a: ImportFlowAction) {
  state = importFlowReducer(state, a);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const getImportSession = () => state;

export function useImportSession(): ImportFlowState {
  return useSyncExternalStore(subscribe, getImportSession, getImportSession);
}

/** S-14a opened: a fresh session in the shop given (null at All shops → "Which shop?"). */
export function startImportSession(o: { shopId: number | null; kind?: CsvKind }) {
  working = false;
  dispatch({ type: 'init', shopId: o.shopId, kind: o.kind });
}

export const importActions = {
  chooseKind: (kind: CsvKind) => dispatch({ type: 'chooseKind', kind }),
  chooseShop: (shopId: number) => dispatch({ type: 'chooseShop', shopId }),
  setChoice: (key: string, choice: MatchChoice) => dispatch({ type: 'setChoice', key, choice }),
  back: () => dispatch({ type: 'back' }),

  /** "Choose CSV file" → 'preview' (go to S-14b), 'error' (message on S-14a) or 'cancelled'. */
  async chooseFile(source: CsvFileSource = expoCsvFiles, database: AppDb = db): Promise<'preview' | 'error' | 'cancelled' | 'busy'> {
    const { shopId, kind } = state;
    if (shopId === null || working) return 'busy';
    working = true;
    dispatch({ type: 'busy' });
    try {
      const r = await chooseCsvFile(source, kind);
      if (r.status === 'cancelled') {
        dispatch({ type: 'cancelled' });
        return 'cancelled';
      }
      if (r.status === 'error') {
        dispatch({ type: 'fileError', message: r.message });
        return 'error';
      }
      await nextFrame(); // parse and preview in separate frames: the spinner keeps turning
      dispatch({ type: 'previewReady', preview: traced('preview', () => buildImportPreview(database, { shopId, fileName: r.fileName, read: r.read })) });
      return 'preview';
    } catch (e) {
      console.error('CSV preview failed', e);
      dispatch({ type: 'importFailed' });
      return 'error';
    } finally {
      working = false;
    }
  },

  /** S-14c "Import" (or S-14b "Continue" with nothing to match) → true = go to S-14d. */
  async doImport(database: AppDb = db): Promise<boolean> {
    if (!state.preview || working) return false;
    working = true;
    dispatch({ type: 'busy' });
    // The write holds the JS thread (one transaction): let the button draw its spinner first.
    const w0 = nowMs();
    await nextFrame();
    importTrace('wait', { ms: nowMs() - w0 });
    if (!state.preview) {
      working = false;
      return false;
    }
    try {
      const preview = state.preview;
      lastWrite.startedAt = nowMs();
      const result = traced('write', () => runImport(database, preview, { choices: state.choices, at: nowLocalIso(), today: todayIso() }), (x) => ({
        created: x.created,
        updated: x.updated,
        skipped: x.skipped,
      }));
      lastWrite.endedAt = nowMs();
      dispatch({ type: 'done', result });
      return true;
    } catch (e) {
      console.error('CSV import failed', e);
      dispatch({ type: 'importFailed' });
      return false;
    } finally {
      working = false;
    }
  },

  /** S-14b "Continue" → 'match' (S-14c), 'done' (imported, S-14d) or 'failed'. */
  async continueFromPreview(database: AppDb = db): Promise<'match' | 'done' | 'failed'> {
    if (nextAfterPreview(state) === 'match') {
      dispatch({ type: 'toMatch' });
      return 'match';
    }
    return (await importActions.doImport(database)) ? 'done' : 'failed';
  },
};

/** Imports log of a shop (newest first). */
export function useImportLog(shopId: number | undefined) {
  'use no memo';
  return useLive(() => listImports(db, shopId), [shopId], ['imports']);
}
