import 'fake-indexeddb/auto';
import { dbClear } from '../js/db.js';

// Cada prueba parte de una base vacía (los archivos con entorno node no tienen localStorage).
beforeEach(async () => {
  for (const s of ['transactions', 'wallets', 'categories', 'budgets']) await dbClear(s);
  globalThis.localStorage?.clear();
});
