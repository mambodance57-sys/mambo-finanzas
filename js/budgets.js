import { dbDelete, dbGet, dbGetAll, dbPut } from './db.js';
import { getTransactionsByMonth } from './transactions.js';
import { getAlert } from './prefs.js';
import { formatQ } from './format.js';

// Límite mensual por categoría de gasto. Solo vive en este dispositivo: no se sincroniza todavía.
export async function getBudgets() {
  return new Map((await dbGetAll('budgets')).map((b) => [b.id, b.amount]));
}

export async function setBudget(categoryId, amount) {
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isFinite(cents) || cents <= 0) throw new Error('Límite inválido');
  await dbPut('budgets', { id: categoryId, amount: cents / 100 });
}

export const deleteBudget = (categoryId) => dbDelete('budgets', categoryId);

// '' = bajo el umbral · 'warn' = alcanzó el umbral · 'over' = superó el límite · null = sin límite.
export function budgetLevel(spent, limit, alert = getAlert()) {
  if (!limit) return null;
  return spent >= limit ? 'over' : spent / limit >= alert ? 'warn' : '';
}

// Mensaje para después de guardar un gasto: solo si cruzó el umbral o el límite con ese movimiento.
export async function budgetAlertFor(tx) {
  if (tx?.type !== 'expense') return null;
  const limit = (await dbGet('budgets', tx.category_id))?.amount;
  if (!limit) return null;
  const [y, m] = tx.date.split('-').map(Number);
  const spent = (await getTransactionsByMonth(y, m, tx.wallet_id))
    .filter((t) => t.category_id === tx.category_id && t.type === 'expense')
    .reduce((s, t) => s + Math.round(t.amount * 100), 0) / 100;
  const now = budgetLevel(spent, limit);
  if (!now || now === budgetLevel(spent - tx.amount, limit)) return null;
  const name = (await dbGet('categories', tx.category_id))?.name ?? 'Categoría';
  const pct = Math.round((spent / limit) * 100);
  return { level: now, text: now === 'over' ? `${name}: superaste el presupuesto (${pct}%)` : `${name}: llevas el ${pct}% del presupuesto de ${formatQ(limit)}` };
}
