/**
 * Data layer (product.md §9): SQLite via expo-sqlite + Drizzle. Money in integer cents, rates in basis points, dates
 * 'YYYY-MM-DD', months 'YYYY-MM'. Repositories are synchronous and take the database first:
 * `const list = useLive(() => listListings(db, { shopIds: [shopId] }), [shopId], ['listings'])` re-renders on writes.
 * Engine input: `loadEngineData(db, { shopIds, throughMonth })`. Deletes with photos take `fileStore` from `@/files`.
 * Jest: import the repo files directly with `makeTestDb()` / `makeTestFiles()` (this index opens the real database).
 */
export { db, DB_NAME } from './client';
export { ensureMigrated, REQUIRED_TABLES } from './migrate';
export type { FileStore } from './files';
export { useLive, useTablesVersion, markTablesChanged, type LiveTable } from './useLive';
export * from './types';
export * from './feeDefaults';
export type { DepositSource, ImportError, ImportKind, OrderSource, ShopColor } from './schema';
export * from './repos/settings';
export * from './repos/shops';
export * from './repos/feeSchedules';
export * from './repos/listings';
export * from './repos/orders';
export * from './repos/entries';
export * from './repos/data';
export * from './toEngine';
