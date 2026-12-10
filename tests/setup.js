import 'fake-indexeddb/auto';
import { dbClear } from '../js/db.js';

// Cada prueba parte de una base vacía.
beforeEach(async () => {
  for (const s of ['transactions', 'wallets', 'categories']) await dbClear(s);
  localStorage.clear();
});
