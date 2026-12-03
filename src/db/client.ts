import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import { CONNECTION_PRAGMAS } from './pragmas';
import * as schema from './schema';
import type { AppDb } from './types';

export const DB_NAME = 'tallyshop.db';

// enableChangeListener: every write fires an event that `useLive` turns into a refresh of the screens reading it.
const sqlite = openDatabaseSync(DB_NAME, { enableChangeListener: true });
sqlite.execSync(CONNECTION_PRAGMAS);

export const expoDb = drizzle(sqlite, { schema });
/** The app's database. Repositories take it first: `listShops(db)`. */
export const db = expoDb as unknown as AppDb;
export { sqlite };
