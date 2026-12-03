/**
 * S-08 Listing editor form: fields, validation, the variations list (add / rename / hide / remove with Undo — removal
 * is applied on Save). Pure functions; the database is read only for the checks that need it.
 */
import { etsyListingIdTaken, listUnitCosts, listVariations, normalizeName } from '@/db/repos/listings';
import type { AppDb, Listing } from '@/db/types';

import { cleanText, isValidIsoDate, type CentsField, type FieldError, type FieldErrors } from '../../shops/logic/common';
import { variationOrderCounts } from './queries';

export const LISTING_NAME_MAX = 140;
/** Labor minutes per unit: whole minutes, at most 100 hours. */
export const LABOR_MINUTES_MAX = 6000;

export interface VariationDraft {
  /** Stable list key: `v<id>` for saved rows, `n<k>` for new ones. */
  key: string;
  id: number | null;
  name: string;
  /** "Unit cost (optional — uses listing cost if empty)": its own cost in force today, null = uses the listing's. */
  unitCostCents: CentsField;
  hidden: boolean;
  /** Orders using it: > 0 → can't be removed, only renamed / hidden. */
  orders: number;
}

/** Photo picked in the editor, applied after Save: none, a new picture, or "Remove". */
export type PhotoChange = null | { uri: string } | 'remove';

export interface ListingForm {
  name: string;
  etsyListingId: string;
  sku: string;
  /** "Price" (reference only — orders keep their real price). */
  priceCents: CentsField;
  /** "Unit cost" — required, $0 allowed with a warning. On edit: the listing's own cost in force today. */
  unitCostCents: CentsField;
  /** "Cost applies from": null = "From the beginning". */
  costFrom: string | null;
  variations: VariationDraft[];
  defaultLabelCents: CentsField;
  /** Only shown when the shop counts labor; null = not set. */
  laborMinutes: number | null;
  photo: PhotoChange;
}

export type ListingField = Exclude<keyof ListingForm, 'variations'> | `variation.${string}.name` | `variation.${string}.unitCostCents`;

let newKey = 0;
const nextKey = () => `n${++newKey}`;

export function newListingForm(): ListingForm {
  return {
    name: '',
    etsyListingId: '',
    sku: '',
    priceCents: null,
    unitCostCents: null,
    costFrom: null,
    variations: [],
    defaultLabelCents: null,
    laborMinutes: null,
    photo: null,
  };
}

/** The listing's own cost row in force on `date` (variation rows ignored). */
function ownCostOn(rows: ReturnType<typeof listUnitCosts>, variationId: number | null, date: string) {
  let best: (typeof rows)[number] | undefined;
  for (const r of rows) {
    if (r.variationId !== variationId || (r.effectiveFrom !== null && r.effectiveFrom > date)) continue;
    if (!best || (r.effectiveFrom ?? '') >= (best.effectiveFrom ?? '')) best = r;
  }
  return best;
}

/** S-08 form for an existing listing, as of `today`. Every key present (an untouched form is not "dirty"). */
export function listingFormOf(db: AppDb, listing: Listing, today: string): ListingForm {
  const costs = listUnitCosts(db, listing.id);
  const own = ownCostOn(costs, null, today);
  const counts = variationOrderCounts(db, listing.id);
  return {
    name: listing.name,
    etsyListingId: listing.etsyListingId ?? '',
    sku: listing.sku ?? '',
    priceCents: listing.priceCents,
    unitCostCents: own?.costCents ?? null,
    costFrom: own?.effectiveFrom ?? null,
    variations: listVariations(db, listing.id, { includeHidden: true }).map((v) => ({
      key: `v${v.id}`,
      id: v.id,
      name: v.name,
      unitCostCents: ownCostOn(costs, v.id, today)?.costCents ?? null,
      hidden: v.hidden,
      orders: counts.get(v.id) ?? 0,
    })),
    defaultLabelCents: listing.defaultLabelCents,
    laborMinutes: listing.laborMinutes,
    photo: null,
  };
}

/** The cost fields of a form: the listing's own cost in force + its date, each variation's own cost. */
export interface CostSnapshot {
  unitCostCents: number | null;
  costFrom: string | null;
  variations: Record<number, number | null>;
}

export function costSnapshotOf(f: ListingForm): CostSnapshot {
  const variations: Record<number, number | null> = {};
  for (const v of f.variations) if (v.id !== null) variations[v.id] = v.unitCostCents;
  return { unitCostCents: f.unitCostCents, costFrom: f.costFrom, variations };
}

/**
 * S-09 saved while S-08 is open (B-32): the database's cost fields moved from `from` to `to`. Fields the seller did not
 * touch (still equal to `from`) take the new value in both the form and its baseline; touched fields keep the seller's
 * value. Returns the new { form, baseline }.
 */
export function rebaseCosts(form: ListingForm, baseline: ListingForm, to: CostSnapshot): { form: ListingForm; baseline: ListingForm } {
  const nf = { ...form };
  const nb = { ...baseline, unitCostCents: to.unitCostCents, costFrom: to.costFrom };
  if (form.unitCostCents === baseline.unitCostCents && form.costFrom === baseline.costFrom) {
    nf.unitCostCents = to.unitCostCents;
    nf.costFrom = to.costFrom;
  }
  nb.variations = baseline.variations.map((v) => (v.id !== null && v.id in to.variations ? { ...v, unitCostCents: to.variations[v.id] } : v));
  nf.variations = form.variations.map((v) => {
    if (v.id === null || !(v.id in to.variations)) return v;
    const before = baseline.variations.find((x) => x.id === v.id);
    return before && before.unitCostCents === v.unitCostCents ? { ...v, unitCostCents: to.variations[v.id] } : v;
  });
  return { form: nf, baseline: nb };
}

// ---------------- Variations list ----------------

/** "Add variation": an empty row at the end. */
export function addVariationDraft(f: ListingForm): ListingForm {
  return { ...f, variations: [...f.variations, { key: nextKey(), id: null, name: '', unitCostCents: null, hidden: false, orders: 0 }] };
}

export function updateVariationDraft(f: ListingForm, key: string, patch: Partial<Pick<VariationDraft, 'name' | 'unitCostCents' | 'hidden'>>): ListingForm {
  return { ...f, variations: f.variations.map((v) => (v.key === key ? { ...v, ...patch } : v)) };
}

export interface RemovedVariation {
  draft: VariationDraft;
  index: number;
}

/**
 * Remove a row (Undo snackbar). A variation with orders can't be removed → `variationHasOrders` ("This variation has
 * orders. Rename or hide it instead.").
 */
export function removeVariationDraft(f: ListingForm, key: string): { ok: true; form: ListingForm; removed: RemovedVariation } | { ok: false; error: FieldError } {
  const index = f.variations.findIndex((v) => v.key === key);
  if (index < 0) return { ok: false, error: { code: 'notFound' } };
  const draft = f.variations[index];
  if (draft.orders > 0) return { ok: false, error: { code: 'variationHasOrders', params: { count: draft.orders } } };
  return { ok: true, form: { ...f, variations: f.variations.filter((v) => v.key !== key) }, removed: { draft, index } };
}

/** Undo of a removal: back at its place. */
export function undoRemoveVariation(f: ListingForm, r: RemovedVariation): ListingForm {
  if (f.variations.some((v) => v.key === r.draft.key)) return f;
  const variations = [...f.variations];
  variations.splice(Math.min(r.index, variations.length), 0, r.draft);
  return { ...f, variations };
}

// ---------------- Validation ----------------

const money = (v: CentsField, required: boolean): FieldError | undefined => {
  if (v === null) return required ? { code: 'amountRequired' } : undefined;
  return v < 0 ? { code: 'amountNegative' } : undefined;
};

/** Checks on leaving a field and on Save. `ctx.id` = the listing being edited. */
export function validateListingForm(db: AppDb, f: ListingForm, ctx: { shopId: number; id?: number }): FieldErrors<ListingField> {
  const e: Record<string, FieldError> = {};
  const name = cleanText(f.name);
  if (!name) e.name = { code: 'listingNameRequired' };
  else if (name.length > LISTING_NAME_MAX) e.name = { code: 'listingNameTooLong', params: { max: LISTING_NAME_MAX } };

  const etsyId = f.etsyListingId.trim();
  if (etsyId) {
    if (!/^\d+$/.test(etsyId)) e.etsyListingId = { code: 'etsyIdDigits' };
    else if (etsyListingIdTaken(db, ctx.shopId, etsyId, ctx.id)) e.etsyListingId = { code: 'etsyIdTaken' };
  }

  if (f.unitCostCents === null) e.unitCostCents = { code: 'unitCostRequired' };
  else if (f.unitCostCents < 0) e.unitCostCents = { code: 'amountNegative' };
  if (f.costFrom !== null && !isValidIsoDate(f.costFrom)) e.costFrom = { code: 'dateInvalid' };

  const price = money(f.priceCents, false);
  if (price) e.priceCents = price;
  const label = money(f.defaultLabelCents, false);
  if (label) e.defaultLabelCents = label;
  if (f.laborMinutes !== null && (!Number.isInteger(f.laborMinutes) || f.laborMinutes < 0 || f.laborMinutes > LABOR_MINUTES_MAX)) {
    e.laborMinutes = { code: 'laborMinutesInvalid', params: { max: LABOR_MINUTES_MAX } };
  }

  const seen = new Set<string>();
  for (const v of f.variations) {
    const n = normalizeName(v.name);
    if (!n) e[`variation.${v.key}.name`] = { code: 'variationNameRequired' };
    else if (seen.has(n)) e[`variation.${v.key}.name`] = { code: 'variationNameTaken' };
    seen.add(n);
    const c = money(v.unitCostCents, false);
    if (c) e[`variation.${v.key}.unitCostCents`] = c;
  }
  return e as FieldErrors<ListingField>;
}

/**
 * Yellow notes that don't block Save: "$0 unit cost → Profit will look higher than it is." A listing created by a CSV
 * import ("Needs unit cost", label $0) highlights BOTH the unit cost and the default label while either is still
 * empty / $0: "Add a unit cost and a label cost — profit looks higher without them." (coordinator, 2B decision).
 */
export function listingWarnings(f: ListingForm, o: { needsCost?: boolean } = {}): { unitCostCents?: FieldError; defaultLabelCents?: FieldError } {
  const w: { unitCostCents?: FieldError; defaultLabelCents?: FieldError } = {};
  const missing = (v: number | null) => v === null || v === 0;
  if (o.needsCost && (missing(f.unitCostCents) || missing(f.defaultLabelCents))) {
    if (missing(f.unitCostCents)) w.unitCostCents = { code: 'needsCostAndLabel' };
    if (missing(f.defaultLabelCents)) w.defaultLabelCents = { code: 'needsCostAndLabel' };
  }
  if (!w.unitCostCents && f.unitCostCents === 0) w.unitCostCents = { code: 'unitCostZero' };
  return w;
}
