/**
 * B-21 bisect switch (trace builds only): `tallyshop://listings/<id>?hide=waterfall,ads` hides blocks of S-07 so the A13
 * can find what is heavy on the UI thread WITHOUT a new build. Ignored (nothing hidden) unless STARTUP_TRACE is on.
 * Blocks: photo (thumbnail → empty box of the same size), hero (hero card incl. RoasBar), roas (RoasBar only),
 * moneywent, waterfall (the SVG card), orders, ads, costs, rows (every ListRow → one plain Txt line),
 * lower (the whole lower part, like a push that never ends), all (every block above). Unknown words are ignored.
 * Remove with the trace (docs/PROFILING.md).
 */
export const S07_BLOCKS = ['photo', 'hero', 'roas', 'moneywent', 'waterfall', 'orders', 'ads', 'costs', 'rows', 'lower'] as const;
export type S07Block = (typeof S07_BLOCKS)[number];
export type S07Hidden = Record<S07Block, boolean> & { active: boolean; label: string };

export function parseS07Hide(raw: string | string[] | undefined, traceOn: boolean): S07Hidden {
  const out = { active: false, label: '' } as S07Hidden;
  for (const b of S07_BLOCKS) out[b] = false;
  if (!traceOn || !raw) return out;
  const words = (Array.isArray(raw) ? raw.join(',') : raw)
    .split(/[,+ ]/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  const all = words.includes('all');
  const hidden: S07Block[] = [];
  for (const b of S07_BLOCKS) {
    if (all || words.includes(b)) {
      out[b] = true;
      hidden.push(b);
    }
  }
  out.active = hidden.length > 0;
  out.label = hidden.join('+');
  return out;
}
