/**
 * Integer-cent arithmetic (product.md §3.1, fact money-precision). Every rounding is half-up on exact integers,
 * so 188.435 can never become 188.43499… in floating point.
 */

/**
 * floor(q) for q ≥ 0. `| 0` is exact below 2^31 and much cheaper than Math.floor in some JS sandboxes (Jest);
 * larger values (> $21M in cents) take Math.floor.
 */
function floorPos(q: number): number {
  return q < 2147483648 ? q | 0 : Math.floor(q);
}

/** Round a / b to the nearest integer, halves away from zero (b > 0). Exact for |a| < 2^53. */
export function divRound(a: number, b: number): number {
  if (a >= 0 && b > 0) return floorPos((2 * a + b) / (2 * b));
  if (b <= 0) throw new RangeError('divRound: divisor must be > 0');
  if (a < 0) return -divRound(-a, b);
  return Math.floor((2 * a + b) / (2 * b));
}

/** round(amount × bp / 10000): a percentage fee in basis points. */
export function bpOf(amountCents: number, bp: number): number {
  const x = amountCents * bp;
  // = divRound(x, 10000), inlined: called several times per order.
  return x >= 0 ? floorPos((2 * x + 10000) / 20000) : -floorPos((-2 * x + 10000) / 20000);
}

/** round(amount × num / den): pro-rating (refund ratio, overlapping days). den = 0 → 0. */
export function mulDivRound(amountCents: number, num: number, den: number): number {
  if (den === 0) return 0;
  return divRound(amountCents * num, den);
}

/** Round a float to cents, halves away from zero (for display averages such as "Per sale"). */
export function roundHalfUp(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

export function sum(values: readonly number[]): number {
  let s = 0;
  for (const v of values) s += v;
  return s;
}

/**
 * Hands the `left` leftover cents (< n) to the parts with the largest remainder, earlier index on ties: the order is
 * (rem desc, index asc). Few cents (or few parts): one scan per cent. Otherwise ONE sort — of encoded numbers in a
 * Float64Array (native numeric sort, no comparator calls: the A13 profile had 121 ms self in comparator sorts) when
 * every remainder is an integer small enough to encode exactly, else of the indexes with a comparator.
 */
function giveLeftover(out: number[], rem: number[], left: number): void {
  const n = out.length;
  if (left <= 0) return;
  if (n <= 8 || left <= 2) {
    while (left > 0) {
      let best = 0;
      for (let i = 1; i < n; i++) if (rem[i] > rem[best]) best = i;
      out[best]++;
      rem[best] = -1;
      left--;
    }
    return;
  }
  let exact = true;
  let max = 0;
  for (let i = 0; i < n; i++) {
    const r = rem[i];
    if (r !== Math.floor(r) || r < 0) {
      exact = false;
      break;
    }
    if (r > max) max = r;
  }
  if (exact && (max + 1) * n < Number.MAX_SAFE_INTEGER) {
    // key = rem·n + (n−1−i): ascending order of keys = (rem asc, index desc); walk it from the end.
    const keys = new Float64Array(n);
    for (let i = 0; i < n; i++) keys[i] = rem[i] * n + (n - 1 - i);
    keys.sort();
    for (let k = 0; k < left; k++) out[n - 1 - (keys[n - 1 - k] % n)]++;
    return;
  }
  const order = new Array<number>(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((a, b) => rem[b] - rem[a] || a - b);
  for (let k = 0; k < left; k++) out[order[k]]++;
}

/**
 * Split `total` cents over `weights` by largest remainder; ties (and every leftover cent) go to the earlier index.
 * All weights 0 → everything to the first part (matches docs/sample-reference.js). Negative weights count as 0;
 * a negative total is split as its absolute value then negated.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (total < 0) return allocate(-total, weights).map((v) => -v);
  if (n === 1) return [total];
  const out = new Array<number>(n).fill(0);
  if (total === 0) return out;
  let W = 0;
  for (let i = 0; i < n; i++) if (weights[i] > 0) W += weights[i];
  if (W === 0) {
    out[0] = total;
    return out;
  }
  const rem = new Array<number>(n);
  let left = total;
  for (let i = 0; i < n; i++) {
    const w = weights[i] > 0 ? weights[i] : 0;
    const p = total * w;
    const base = floorPos(p / W);
    out[i] = base;
    rem[i] = p - base * W;
    left -= base;
  }
  // Hand out the leftover cents (< n): largest remainder first, earlier index on ties.
  giveLeftover(out, rem, left);
  return out;
}

/**
 * allocate() for several totals over the same weights in one pass (the Order-item split of §3.3).
 * Same result as calling allocate(total, weights) for each total.
 */
export function allocateMany(totals: readonly number[], weights: readonly number[]): number[][] {
  const n = weights.length;
  const m = totals.length;
  const outs: number[][] = new Array(m);
  if (n <= 1) {
    for (let k = 0; k < m; k++) outs[k] = n === 0 ? [] : [totals[k]];
    return outs;
  }
  // Clamp weights once.
  const w: number[] = new Array(n);
  let W = 0;
  for (let i = 0; i < n; i++) {
    const x = weights[i] > 0 ? weights[i] : 0;
    w[i] = x;
    W += x;
  }
  const rem: number[] = new Array(n);
  for (let k = 0; k < m; k++) {
    const t = totals[k];
    const out: number[] = new Array(n);
    outs[k] = out;
    if (t === 0 || W === 0) {
      for (let i = 0; i < n; i++) out[i] = 0;
      out[0] = t;
      continue;
    }
    const neg = t < 0;
    const total = neg ? -t : t;
    let left = total;
    for (let i = 0; i < n; i++) {
      const p = total * w[i];
      const base = floorPos(p / W);
      out[i] = base;
      rem[i] = p - base * W;
      left -= base;
    }
    giveLeftover(out, rem, left);
    if (neg) for (let i = 0; i < n; i++) out[i] = -out[i];
  }
  return outs;
}

/** Compare a/b with c/d for non-negative integers (b, d > 0) without float error: -1, 0 or 1. */
export function compareRatio(a: number, b: number, c: number, d: number): number {
  const l = BigInt(a) * BigInt(d);
  const r = BigInt(c) * BigInt(b);
  return l < r ? -1 : l > r ? 1 : 0;
}
