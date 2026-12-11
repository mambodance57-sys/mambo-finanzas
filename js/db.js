// IndexedDB mínima: stores con keyPath "id". Subir la versión crea solo los stores que falten.
const STORES = ['transactions', 'wallets', 'categories', 'budgets'];
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('mambofinanzas', 2);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opening;
}

// Resuelve con el resultado de la petición cuando la transacción termina.
async function run(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const dbPut = (store, rec) => run(store, 'readwrite', (o) => o.put(rec));
// Muchos registros en una sola transacción (bajar miles de filas una a una sería lento).
export async function dbPutMany(store, recs) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const o = tx.objectStore(store);
    recs.forEach((r) => o.put(r));
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
export const dbGet = (store, id) => run(store, 'readonly', (o) => o.get(id));
export const dbGetAll = (store) => run(store, 'readonly', (o) => o.getAll());
export const dbDelete = (store, id) => run(store, 'readwrite', (o) => o.delete(id));
export const dbClear = (store) => run(store, 'readwrite', (o) => o.clear());

export async function dbGetUnsynced(store) {
  return (await dbGetAll(store)).filter((r) => r.is_synced === false);
}

export async function dbMarkSynced(store, id) {
  const rec = await dbGet(store, id);
  if (rec) await dbPut(store, { ...rec, is_synced: true });
}
