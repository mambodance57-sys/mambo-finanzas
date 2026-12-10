import { getMonthlyReport } from '../js/reports.js';
import { createTransaction } from '../js/transactions.js';
import { seedCategories, WALLET_IDS } from '../js/categories.js';

const C = (n) => `33333333-3333-3333-3333-${String(n).padStart(12, '0')}`;
// 1 Paquetes mensuales (Academia ingreso) · 8 Renta de local (Academia gasto)
// 24 Comida (Personal gasto) · 25 Transporte (Personal gasto) · 14 Shows (Personal ingreso)
const add = (over) =>
  createTransaction({
    wallet_id: WALLET_IDS.Personal,
    category_id: C(24),
    type: 'expense',
    amount: 10,
    date: '2026-12-10',
    ...over,
  });

beforeEach(seedCategories);

describe('getMonthlyReport', () => {
  it('mes vacío: todo en cero', async () => {
    const r = await getMonthlyReport(2026, 12);
    expect(r).toEqual({
      totalIncome: 0,
      totalExpense: 0,
      balance: 0,
      byCategory: [],
      comparison: { prevIncome: 0, prevExpense: 0 },
    });
  });

  it('suma en centavos, sin errores de punto flotante', async () => {
    await add({ amount: 0.1 });
    await add({ amount: 0.2 });
    const r = await getMonthlyReport(2026, 12);
    expect(r.totalExpense).toBe(0.3);
  });

  it('calcula ingresos, gastos y balance', async () => {
    await add({ type: 'income', category_id: C(14), amount: 500.5 });
    await add({ amount: 120.25 });
    const r = await getMonthlyReport(2026, 12);
    expect(r.totalIncome).toBe(500.5);
    expect(r.totalExpense).toBe(120.25);
    expect(r.balance).toBe(380.25);
  });

  it('agrupa por categoría, de mayor a menor, con su tipo', async () => {
    await add({ category_id: C(24), amount: 30 });
    await add({ category_id: C(24), amount: 20 });
    await add({ category_id: C(25), amount: 70 });
    const r = await getMonthlyReport(2026, 12);
    expect(r.byCategory).toEqual([
      { category: 'Transporte', total: 70, type: 'expense' },
      { category: 'Comida', total: 50, type: 'expense' },
    ]);
  });

  it('una categoría desconocida cae en "Sin categoría"', async () => {
    await add({ category_id: 'no-existe', amount: 5 });
    await add({ category_id: 'tampoco', amount: 6 });
    const r = await getMonthlyReport(2026, 12);
    expect(r.byCategory).toEqual([{ category: 'Sin categoría', total: 11, type: 'expense' }]);
  });

  it('filtra por billetera', async () => {
    await add({ amount: 10 });
    await add({ wallet_id: WALLET_IDS.Academia, category_id: C(8), amount: 90 });
    expect((await getMonthlyReport(2026, 12, WALLET_IDS.Academia)).totalExpense).toBe(90);
    expect((await getMonthlyReport(2026, 12, WALLET_IDS.Personal)).totalExpense).toBe(10);
    expect((await getMonthlyReport(2026, 12)).totalExpense).toBe(100);
  });

  it('compara con el mes anterior', async () => {
    await add({ date: '2026-11-20', amount: 40 });
    await add({ date: '2026-11-21', type: 'income', category_id: C(14), amount: 60 });
    const r = await getMonthlyReport(2026, 12);
    expect(r.comparison).toEqual({ prevIncome: 60, prevExpense: 40 });
  });

  it('enero compara con diciembre del año anterior', async () => {
    await add({ date: '2025-12-31', amount: 77 });
    await add({ date: '2026-01-01', amount: 5 });
    const r = await getMonthlyReport(2026, 1);
    expect(r.totalExpense).toBe(5);
    expect(r.comparison.prevExpense).toBe(77);
  });
});
