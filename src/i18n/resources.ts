import common from './en/common.json';
import guide from './en/guide.json';
import listings from './en/listings.json';
import orders from './en/orders.json';
import payouts from './en/payouts.json';
import profit from './en/profit.json';
import system from './en/system.json';
import ui from './en/ui.json';

/**
 * One namespace per file so the parallel sessions never edit the same JSON (PLAN.md Phase 2):
 * - common   — shared words (tabs, actions, "Just math", "Not affiliated with Etsy"). 1A / coordinator only; add sparingly.
 * - ui       — UI kit: status chips, a11y labels of shared components, gallery (1D)
 * - listings — S-02, S-02a, S-03, S-06…S-09, S-19, S-19a, S-20, S-20a: shops, listings, costs, fee schedule, overheads (2A)
 * - orders   — S-10…S-14d: orders, refunds, CSV import (2B)
 * - profit   — S-04, S-05, S-15, S-16: overview, period, ads (2C)
 * - payouts  — S-17, S-18, S-21: payouts, deposits, reports (2D)
 * - system   — S-01, S-22…S-24, S-26, S-27, lock screen, reminders: onboarding, settings, backup, lock (2E)
 * - guide    — S-25 Guide list + S-25a article texts (2E)
 * A new language = a new folder next to `en/` with the same files, added below.
 */
export const resources = {
  en: { common, ui, listings, orders, profit, payouts, system, guide },
} as const;

export const namespaces = ['common', 'ui', 'listings', 'orders', 'profit', 'payouts', 'system', 'guide'] as const;
export type Namespace = (typeof namespaces)[number];
export const defaultNS = 'common' satisfies Namespace;
