/**
 * S-14 four steps as a pure state machine: a Choose file → b Preview → c Match listings (only when needed) → d Done.
 * The hook (hooks.ts) does the I/O and dispatches; tests drive the reducer directly.
 */
import type { CsvKind } from '@/csv';
import { t } from '@/i18n';

import { defaultChoices, needsMatching, type ImportPreview, type MatchChoice } from './importPreview';
import type { ImportResult } from './importRun';

export type ImportStep = 'choose' | 'preview' | 'match' | 'done';

export interface ImportFlowState {
  step: ImportStep;
  /** S-14a card; Order Items first ("Recommended"). */
  kind: CsvKind;
  /** Required: at All shops the screen asks "Which shop?" (null until chosen). */
  shopId: number | null;
  /** Picking / reading / importing. */
  busy: boolean;
  /** S-14a file problem + [Choose another file]. */
  fileError: string | null;
  preview: ImportPreview | null;
  choices: Record<string, MatchChoice>;
  result: ImportResult | null;
  /** The write failed (nothing imported). */
  saveError: string | null;
}

export const IMPORT_KINDS: readonly CsvKind[] = ['orderItems', 'orders', 'deposits'];

export function initialImportFlow(o: { shopId: number | null; kind?: CsvKind }): ImportFlowState {
  return { step: 'choose', kind: o.kind ?? 'orderItems', shopId: o.shopId, busy: false, fileError: null, preview: null, choices: {}, result: null, saveError: null };
}

export type ImportFlowAction =
  | { type: 'init'; shopId: number | null; kind?: CsvKind }
  | { type: 'chooseKind'; kind: CsvKind }
  | { type: 'chooseShop'; shopId: number }
  | { type: 'busy' }
  | { type: 'cancelled' }
  | { type: 'fileError'; message: string }
  | { type: 'previewReady'; preview: ImportPreview }
  | { type: 'toMatch' }
  | { type: 'setChoice'; key: string; choice: MatchChoice }
  | { type: 'done'; result: ImportResult }
  | { type: 'importFailed' }
  | { type: 'back' }
  | { type: 'reset' };

/** "Choose CSV file" is enabled once a shop is set (All shops: after "Which shop?"). */
export const canChooseFile = (s: ImportFlowState) => s.shopId !== null && !s.busy;

/** After the preview: S-14c when names need matching, else import straight away. */
export const nextAfterPreview = (s: ImportFlowState): 'match' | 'import' => (s.preview && needsMatching(s.preview) ? 'match' : 'import');

export function importFlowReducer(s: ImportFlowState, a: ImportFlowAction): ImportFlowState {
  switch (a.type) {
    case 'init':
      return initialImportFlow({ shopId: a.shopId, kind: a.kind });
    case 'chooseKind':
      return s.step === 'choose' ? { ...s, kind: a.kind, fileError: null } : s;
    case 'chooseShop':
      return s.step === 'choose' ? { ...s, shopId: a.shopId, fileError: null } : s;
    case 'busy':
      return { ...s, busy: true, saveError: null };
    case 'cancelled':
      return { ...s, busy: false };
    case 'fileError':
      return { ...s, busy: false, step: 'choose', fileError: a.message, preview: null };
    case 'previewReady':
      return { ...s, busy: false, step: 'preview', fileError: null, preview: a.preview, choices: defaultChoices(a.preview) };
    case 'toMatch':
      return s.preview && needsMatching(s.preview) ? { ...s, step: 'match' } : s;
    case 'setChoice':
      return { ...s, choices: { ...s.choices, [a.key]: a.choice } };
    case 'done':
      return { ...s, busy: false, step: 'done', result: a.result, saveError: null };
    case 'importFailed':
      return { ...s, busy: false, saveError: t('orders:s14d.failed') };
    case 'back':
      if (s.busy) return s;
      if (s.step === 'match') return { ...s, step: 'preview' };
      if (s.step === 'preview') return { ...s, step: 'choose', preview: null, choices: {} };
      return s;
    case 'reset':
      return initialImportFlow({ shopId: s.shopId, kind: s.kind });
  }
}
