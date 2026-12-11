import { dbPut, dbGetAll, dbDelete } from './db.js';
import { getSupabase, getUser } from './supabase.js';
import { localDate } from './format.js';

// Devuelve el monto redondeado a centavos, o null si no es un número > 0.
function toAmount(v) {
  if (typeof v === 'string') v = v.trim() === '' ? NaN : Number(v);
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const cents = Math.round((v + Number.EPSILON) * 100) / 100;
  return cents > 0 ? cents : null;
}

function validDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && localDate(new Date(`${s}T00:00:00`)) === s;
}

export async function createTransaction(data = {}) {
  const amount = toAmount(data.amount);
  if (amount === null) throw new Error('Monto inválido');
  if (data.type !== 'income' && data.type !== 'expense') throw new Error('Tipo inválido');
  if (!data.wallet_id) throw new Error('Falta la billetera');
  if (!data.category_id) throw new Error('Falta la categoría');
  const date = data.date ?? localDate();
  if (!validDate(date)) throw new Error('Fecha inválida');

  const tx = {
    id: crypto.randomUUID(),
    wallet_id: data.wallet_id,
    category_id: data.category_id,
    type: data.type,
    amount,
    description: data.description ?? '',
    date,
    receipt_url: data.receipt_url ?? null,
    created_at: new Date().toISOString(),
    is_synced: false,
  };
  if (data._pendingPhoto) tx._pendingPhoto = data._pendingPhoto;
  await dbPut('transactions', tx);
  return tx;
}

export async function getTransactions({ wallet_id, category_id, from, to } = {}) {
  return (await dbGetAll('transactions'))
    .filter(
      (t) =>
        (!wallet_id || t.wallet_id === wallet_id) &&
        (!category_id || t.category_id === category_id) &&
        (!from || t.date >= from) &&
        (!to || t.date <= to),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
}

export const deleteTransaction = (id) => dbDelete('transactions', id);

// Un movimiento ya subido se borra primero en el servidor; si no hay internet o sesión no se puede borrar sin dejarlo vivo en la nube.
export async function removeTransaction(tx) {
  if (tx.is_synced) {
    if (!navigator.onLine) throw new Error('Necesitas internet para borrar un movimiento que ya está en la nube.');
    const sb = await getSupabase();
    if (!(await getUser())) throw new Error('Inicia sesión para borrar un movimiento que ya está en la nube.');
    const { error } = await sb.from('transactions').delete().eq('id', tx.id);
    if (error) throw new Error(`No se pudo borrar: ${error.message}`);
  }
  await deleteTransaction(tx.id);
}

// month: 1-12. Compara por prefijo "YYYY-MM" para no depender del largo del mes.
export async function getTransactionsByMonth(year, month, wallet_id) {
  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  return (await getTransactions({ wallet_id })).filter((t) => t.date.startsWith(prefix));
}
