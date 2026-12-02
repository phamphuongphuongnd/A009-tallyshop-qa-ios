/** React side of S-13 (the sheet comes later, Phase 2 (b)). Pure rules and the preview are in refundForm.ts. */
import { useReducer, useState } from 'react';

import { db } from '@/db/client';
import { useEngineModel } from '@/state';

import {
  isRefundFormDirty,
  loadRefundSheet,
  newRefundForm,
  refundFormReducer,
  refundPreview,
  restockableDisabled,
  saveRefundForm,
  validateRefundForm,
  type RefundField,
  type RefundFormErrors,
} from './refundForm';

/** S-13 for an order of any shop (the shared model of every shop). */
export function useRefundForm(o: { orderId: number }) {
  'use no memo';
  const { model, sp } = useEngineModel('all');
  const today = sp.today;
  const [sheet] = useState(() => loadRefundSheet(db, model, o.orderId, today));
  const initial = sheet?.values ?? newRefundForm(today);
  const [values, dispatch] = useReducer(refundFormReducer, initial);
  const [touched, setTouched] = useState<ReadonlySet<RefundField>>(new Set());
  const [submitted, setSubmitted] = useState(false);

  const all: RefundFormErrors = sheet ? validateRefundForm(values, { today, orderDate: sheet.orderDate, maxCents: sheet.revenueCents }) : {};
  const errors = submitted ? all : Object.fromEntries(Object.entries(all).filter(([k]) => touched.has(k as RefundField)));

  return {
    /** undefined = the order is gone. */
    sheet,
    values,
    dispatch,
    errors,
    restockableDisabled: restockableDisabled(values),
    preview: sheet ? refundPreview(model, o.orderId, values, sheet.existingRefundId) : null,
    dirty: isRefundFormDirty(values, initial),
    blur: (field: RefundField) => setTouched((s) => new Set(s).add(field)),
    save: () => {
      setSubmitted(true);
      if (!sheet) return { ok: false as const, errors: {} };
      return saveRefundForm(db, sheet, values, today);
    },
  };
}
