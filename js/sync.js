import { dbPut, dbPutMany, dbGetAll, dbGetUnsynced, dbMarkSynced } from './db.js';
import { getSupabase, getUser } from './supabase.js';
import { uploadReceipt } from './photos.js';

const PAGE = 1000; // límite de filas por petición de Supabase
let running = null;

export const isOnline = () => navigator.onLine;

// Una sola ejecución a la vez: las llamadas simultáneas comparten la misma promesa.
export function syncToServer() {
  return (running ??= push().finally(() => (running = null)));
}

async function push() {
  if (!isOnline() || !(await getUser())) return { synced: 0, failed: 0 };
  const sb = await getSupabase();
  let synced = 0;
  let failed = 0;
  // Las categorías propias suben primero. Si el servidor aún no las acepta, sus movimientos esperan (no se pierden ni cuentan como fallidos).
  const waiting = new Set();
  for (const c of await dbGetUnsynced('categories')) {
    const { is_synced, custom, ...row } = c;
    const { error } = await sb.from('categories').upsert(row);
    if (error) waiting.add(c.id);
    else await dbMarkSynced('categories', c.id);
  }
  for (let tx of await dbGetUnsynced('transactions')) {
    if (waiting.has(tx.category_id)) continue;
    try {
      if (tx._pendingPhoto) {
        const receipt_url = await uploadReceipt(tx._pendingPhoto, tx.id);
        const { _pendingPhoto, ...rest } = tx;
        tx = { ...rest, receipt_url };
        await dbPut('transactions', tx); // si el envío falla, no se vuelve a subir la foto
      }
      const { is_synced, _pendingPhoto, ...row } = tx;
      const { error } = await sb.from('transactions').upsert(row); // upsert: reintentar es seguro
      if (error) throw error;
      await dbMarkSynced('transactions', tx.id);
      synced++;
    } catch {
      failed++;
    }
  }
  return { synced, failed };
}

// Trae todo del servidor sin pisar lo que se editó aquí y aún no se ha subido.
export async function syncFromServer() {
  const sb = await getSupabase();
  for (const table of ['wallets', 'categories']) {
    const { data, error } = await sb.from(table).select('*');
    if (error) throw error;
    await dbPutMany(table, data);
  }
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from('transactions').select('*').order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  const dirty = new Set((await dbGetUnsynced('transactions')).map((t) => t.id));
  await dbPutMany('transactions', rows.filter((r) => !dirty.has(r.id)).map((r) => ({ ...r, is_synced: true })));
  return rows.length;
}

let autoSync = false;
export function startAutoSync() {
  if (autoSync) return;
  autoSync = true;
  window.addEventListener('online', () => syncToServer().catch(() => {}));
}
