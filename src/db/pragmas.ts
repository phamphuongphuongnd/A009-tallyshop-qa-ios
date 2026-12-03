/**
 * Connection setup for the app's main SQLite connection (client.ts). Kept apart from the expo-sqlite import so Jest can
 * run it on better-sqlite3.
 * - WAL: readers don't block the writer.
 * - foreign_keys: cascades and the "listing with orders" guard.
 * - busy_timeout: restore (2E) writes through a second connection with BEGIN IMMEDIATE; a write on this connection at
 *   that moment waits up to 5 s instead of failing at once with "database is locked".
 */
export const BUSY_TIMEOUT_MS = 5000;
export const CONNECTION_PRAGMAS = `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS};`;
