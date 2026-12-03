/**
 * Shared app state: the shop on screen + the period (S-03, S-05). Hooks: `useShopAndPeriod`, `useEngineModel`,
 * `usePeriodView`. Pure helpers are exported too (period resolving, shop fallback, today's date).
 */
export * from './shopAndPeriod';
export { readPeriodChoice, readShopSelection, savePeriodChoice, saveShopSelection, readDismissedCards, saveDismissedCards } from './shopAndPeriodStore';
export { cachedEngineModel, cachedListingInPeriod, cachedPeriodView, memoForModel, peekPeriodView, peekSharedModel, sharedEngineModel } from './engineCache';
export { useAfterFrame } from './afterFrame';
export { cancelIdleTasks, notifyInteraction, releaseIdleQueue, replaceIdleTasks, QUIET_MS } from './idleQueue';
export { todayIso } from './today';
export { ENGINE_TABLES, useEngineModel, useEngineModelFor, useSharedModel, usePeriodView, usePeriodViewReady, useShopAndPeriod, useWarmPeriodViews, useWarmAllPeriodViews, presetPeriods, COMMON_PRESETS, type ShopAndPeriod } from './useShopAndPeriod';
