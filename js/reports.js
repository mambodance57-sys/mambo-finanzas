import { dbGetAll } from './db.js';
import { getTransactionsByMonth } from './transactions.js';

const cents = (n) => Math.round(n * 100);

// Sumas en centavos enteros: 0.1 + 0.2 da exactamente 0.3.
function sumByType(txs) {
  let income = 0;
  let expense = 0;
  for (const t of txs) (t.type === 'income' ? (income += cents(t.amount)) : (expense += cents(t.amount)));
  return { income, expense };
}

export async function getMonthlyReport(year, month, walletId) {
  const [txs, cats] = await Promise.all([getTransactionsByMonth(year, month, walletId), dbGetAll('categories')]);
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const groups = new Map();
  for (const t of txs) {
    const category = names.get(t.category_id) ?? 'Sin categoría';
    const key = `${t.type}|${category}`;
    const g = groups.get(key) ?? { category, total: 0, type: t.type };
    g.total += cents(t.amount);
    groups.set(key, g);
  }
  const { income, expense } = sumByType(txs);
  const [py, pm] = month === 1 ? [year - 1, 12] : [year, month - 1];
  const prev = sumByType(await getTransactionsByMonth(py, pm, walletId));

  return {
    totalIncome: income / 100,
    totalExpense: expense / 100,
    balance: (income - expense) / 100,
    byCategory: [...groups.values()]
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category))
      .map((g) => ({ ...g, total: g.total / 100 })),
    comparison: { prevIncome: prev.income / 100, prevExpense: prev.expense / 100 },
  };
}
