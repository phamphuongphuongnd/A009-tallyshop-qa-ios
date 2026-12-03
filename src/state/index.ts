/**
 * Shared app state: the shop on screen + the period (S-03, S-05). Hooks: `useShopAndPeriod`, `useEngineModel`,
 * `usePeriodView`. Pure helpers are exported too (period resolving, shop fallback, today's date).
 */
export * from './shopAndPeriod';
export { readPeriodChoice, readShopSelection, savePeriodChoice, saveShopSelection, readDismissedCards, saveDismissedCards } from './shopAndPeriodStore';
export { cachedEngineModel, cachedPeriodView, memoForModel, sharedEngineModel } from './engineCache';
export { todayIso } from './today';
export { ENGINE_TABLES, useEngineModel, useEngineModelFor, useSharedModel, usePeriodView, useShopAndPeriod, type ShopAndPeriod } from './useShopAndPeriod';
