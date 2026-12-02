/**
 * The three Etsy CSV files (product.md §6) → plain objects. No DB, no buyer data.
 * - Order Items ("EtsySoldOrderItems"): one row per item → grouped by Order ID; Order Shipping / Order Sales Tax /
 *   Shipping Discount repeat on every row of the order and are taken once.
 * - Orders ("EtsySoldOrders"): real processing fee; Adjusted Order Total < Order Total → partial refund.
 * - Deposits ("EtsyDeposits").
 * An order with any unreadable row is left out whole (its rows are listed as errors).
 */
import {
  isFileError,
  missingColumn,
  readTable,
  RowReader,
  type CsvFileError,
  type CsvRowError,
  type CsvTable,
} from './parse';

export type CsvKind = 'orderItems' | 'orders' | 'deposits';

export const REQUIRED_COLUMNS: Record<CsvKind, readonly string[]> = {
  orderItems: ['Sale Date', 'Item Name', 'Quantity', 'Price', 'Order ID'],
  orders: ['Sale Date', 'Order ID', 'Order Total'],
  deposits: ['Date', 'Amount'],
};

export const KIND_NAME: Record<CsvKind, string> = { orderItems: 'Order Items', orders: 'Orders', deposits: 'Deposits' };

export interface VariationPair {
  name: string;
  value: string;
}

export interface CsvOrderItem {
  rowNumber: number;
  itemName: string;
  etsyListingId: string | null;
  etsyTransactionId: string | null;
  /** "Size:Large 16 oz" → [{ name: 'Size', value: 'Large 16 oz' }]. */
  variations: VariationPair[];
  /** Values after ":" joined with " / " — matched against Variation names; null = no variation. */
  variationName: string | null;
  qty: number;
  unitPriceCents: number;
  /** "Discount Amount" of this line. */
  itemDiscountCents: number;
  itemTotalCents: number | null;
  sku: string | null;
}

export interface CsvItemsOrder {
  etsyOrderId: string;
  orderDate: string;
  shippingCents: number;
  shippingDiscountCents: number;
  salesTaxCents: number;
  dateShipped: string | null;
  items: CsvOrderItem[];
  rowNumbers: number[];
}

export interface CsvOrderRow {
  rowNumber: number;
  etsyOrderId: string;
  orderDate: string;
  orderTotalCents: number;
  orderValueCents: number | null;
  discountCents: number | null;
  shippingDiscountCents: number | null;
  shippingCents: number | null;
  salesTaxCents: number | null;
  /** "Card Processing Fees" → procFee "from Etsy"; null when the column is missing or empty. */
  procFeeActualCents: number | null;
  adjustedOrderTotalCents: number | null;
  /** Order Total − Adjusted Order Total when lower, else 0 (a partial Refund to create / update). */
  refundCents: number;
  status: string | null;
}

export interface CsvDepositRow {
  rowNumber: number;
  depositDate: string;
  amountCents: number;
  status: string | null;
}

interface ReadBase {
  ok: true;
  /** Data rows in the file (empty lines not counted). */
  rowCount: number;
  errors: CsvRowError[];
  /** Buyer / personal columns present in the file and ignored. */
  ignoredColumns: string[];
}

export interface OrderItemsRead extends ReadBase {
  kind: 'orderItems';
  orders: CsvItemsOrder[];
}
export interface OrdersRead extends ReadBase {
  kind: 'orders';
  orders: CsvOrderRow[];
}
export interface DepositsRead extends ReadBase {
  kind: 'deposits';
  deposits: CsvDepositRow[];
}

export interface CsvReadFailure {
  ok: false;
  kind: CsvKind;
  error: CsvFileError;
}

function open(text: string, kind: CsvKind): CsvTable | CsvReadFailure {
  const t = readTable(text);
  if (isFileError(t)) return { ok: false, kind, error: t };
  const miss = missingColumn(t, REQUIRED_COLUMNS[kind]);
  if (miss) {
    return {
      ok: false,
      kind,
      error: {
        kind: 'missingColumn',
        column: miss,
        message: `This doesn't look like an Etsy ${KIND_NAME[kind]} CSV. Missing column: ${miss}.`,
      },
    };
  }
  if (t.rows.length === 0) {
    return {
      ok: false,
      kind,
      error: { kind: 'empty', message: kind === 'deposits' ? 'This file has no deposits.' : 'This file has no orders.' },
    };
  }
  return t;
}

/** "Size:Large 16 oz,Color:Blue" → pairs. A comma inside a value stays when the next part has no ":". */
export function parseVariations(s: string): VariationPair[] {
  const t = s.trim();
  if (t === '') return [];
  const parts: string[] = [];
  for (const seg of t.split(',')) {
    if (parts.length > 0 && !seg.includes(':')) parts[parts.length - 1] += `,${seg}`;
    else parts.push(seg);
  }
  return parts
    .map((p) => {
      const i = p.indexOf(':');
      return i < 0 ? { name: '', value: p.trim() } : { name: p.slice(0, i).trim(), value: p.slice(i + 1).trim() };
    })
    .filter((p) => p.value !== '');
}

function idText(s: string): string | null {
  const t = s.trim();
  return t === '' ? null : t;
}

export function readOrderItemsCsv(text: string): OrderItemsRead | CsvReadFailure {
  const t = open(text, 'orderItems');
  if ('ok' in t) return t;
  const errors: CsvRowError[] = [];
  const byOrder = new Map<string, CsvItemsOrder>();
  const badOrders = new Set<string>();

  for (const row of t.rows) {
    const r = new RowReader(row);
    const etsyOrderId = r.text('Order ID', true);
    const orderDate = r.date('Sale Date');
    const itemName = r.text('Item Name', true);
    const qty = r.count('Quantity');
    const price = r.money('Price', { required: true, fallback: 0 }) as number;
    const discount = r.money('Discount Amount', { fallback: 0 }) as number;
    const shipping = r.money('Order Shipping', { fallback: 0 }) as number;
    const shipDisc = r.money('Shipping Discount', { fallback: 0 }) as number;
    const tax = r.money('Order Sales Tax', { fallback: 0 }) as number;
    const itemTotal = r.money('Item Total');
    r.usd('Currency');
    const shippedRaw = r.raw('Date Shipped');
    errors.push(...r.errors);
    if (!r.ok) {
      if (etsyOrderId) badOrders.add(etsyOrderId);
      continue;
    }
    const variations = parseVariations(r.raw('Variations'));
    const item: CsvOrderItem = {
      rowNumber: row.rowNumber,
      itemName,
      etsyListingId: idText(r.raw('Listing ID')),
      etsyTransactionId: idText(r.raw('Transaction ID')),
      variations,
      variationName: variations.length ? variations.map((v) => v.value).join(' / ') : null,
      qty,
      unitPriceCents: price,
      itemDiscountCents: Math.abs(discount),
      itemTotalCents: itemTotal,
      sku: idText(r.raw('SKU')),
    };
    let o = byOrder.get(etsyOrderId);
    if (!o) {
      o = {
        etsyOrderId,
        orderDate,
        shippingCents: shipping,
        shippingDiscountCents: Math.abs(shipDisc),
        salesTaxCents: tax,
        dateShipped: shippedRaw === '' ? null : (parseDateOrNull(shippedRaw) ?? null),
        items: [],
        rowNumbers: [],
      };
      byOrder.set(etsyOrderId, o);
    }
    o.items.push(item);
    o.rowNumbers.push(row.rowNumber);
  }
  const orders = [...byOrder.values()].filter((o) => !badOrders.has(o.etsyOrderId));
  return { ok: true, kind: 'orderItems', rowCount: t.rows.length, errors, ignoredColumns: t.droppedColumns, orders };
}

function parseDateOrNull(s: string): string | null {
  const r = new RowReader({ rowNumber: 0, cells: { d: s } });
  const d = r.date('d');
  return r.ok ? d : null;
}

export function readOrdersCsv(text: string): OrdersRead | CsvReadFailure {
  const t = open(text, 'orders');
  if ('ok' in t) return t;
  const errors: CsvRowError[] = [];
  const orders: CsvOrderRow[] = [];
  const seen = new Set<string>();
  for (const row of t.rows) {
    const r = new RowReader(row);
    const etsyOrderId = r.text('Order ID', true);
    const orderDate = r.date('Sale Date');
    const total = r.money('Order Total', { required: true, fallback: 0 }) as number;
    const adjusted = r.money('Adjusted Order Total');
    const proc = r.money('Card Processing Fees');
    const value = r.money('Order Value');
    const disc = r.money('Discount Amount');
    const shipDisc = r.money('Shipping Discount');
    const ship = r.money('Shipping');
    const tax = r.money('Sales Tax');
    r.usd('Currency');
    errors.push(...r.errors);
    if (!r.ok || seen.has(etsyOrderId)) continue;
    seen.add(etsyOrderId);
    orders.push({
      rowNumber: row.rowNumber,
      etsyOrderId,
      orderDate,
      orderTotalCents: total,
      orderValueCents: value,
      discountCents: disc === null ? null : Math.abs(disc),
      shippingDiscountCents: shipDisc === null ? null : Math.abs(shipDisc),
      shippingCents: ship,
      salesTaxCents: tax,
      procFeeActualCents: proc === null ? null : Math.abs(proc),
      adjustedOrderTotalCents: adjusted,
      refundCents: adjusted !== null && adjusted < total ? total - adjusted : 0,
      status: idText(r.raw('Status')),
    });
  }
  return { ok: true, kind: 'orders', rowCount: t.rows.length, errors, ignoredColumns: t.droppedColumns, orders };
}

export function readDepositsCsv(text: string): DepositsRead | CsvReadFailure {
  const t = open(text, 'deposits');
  if ('ok' in t) return t;
  const errors: CsvRowError[] = [];
  const deposits: CsvDepositRow[] = [];
  for (const row of t.rows) {
    const r = new RowReader(row);
    const depositDate = r.date('Date');
    const amount = r.money('Amount', { required: true, fallback: 0 }) as number;
    r.usd('Currency');
    errors.push(...r.errors);
    if (!r.ok) continue;
    deposits.push({ rowNumber: row.rowNumber, depositDate, amountCents: Math.abs(amount), status: idText(r.raw('Status')) });
  }
  return { ok: true, kind: 'deposits', rowCount: t.rows.length, errors, ignoredColumns: t.droppedColumns, deposits };
}

/** Read any of the three by kind (S-14a "Which file?"). */
export function readEtsyCsv(kind: 'orderItems', text: string): OrderItemsRead | CsvReadFailure;
export function readEtsyCsv(kind: 'orders', text: string): OrdersRead | CsvReadFailure;
export function readEtsyCsv(kind: 'deposits', text: string): DepositsRead | CsvReadFailure;
export function readEtsyCsv(kind: CsvKind, text: string): OrderItemsRead | OrdersRead | DepositsRead | CsvReadFailure {
  if (kind === 'orderItems') return readOrderItemsCsv(text);
  if (kind === 'orders') return readOrdersCsv(text);
  return readDepositsCsv(text);
}
