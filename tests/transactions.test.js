import {
  createTransaction,
  getTransactions,
  deleteTransaction,
  getTransactionsByMonth,
} from '../js/transactions.js';
import { dbGet } from '../js/db.js';
import { WALLET_IDS } from '../js/categories.js';
import { localDate } from '../js/format.js';

const base = {
  wallet_id: WALLET_IDS.Personal,
  category_id: '33333333-3333-3333-3333-000000000021',
  type: 'expense',
  amount: 25,
};

describe('createTransaction', () => {
  it('crea el registro local sin sincronizar', async () => {
    const tx = await createTransaction({ ...base, description: 'Almuerzo' });
    expect(tx.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(tx.is_synced).toBe(false);
    expect(tx.description).toBe('Almuerzo');
    expect(tx.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(await dbGet('transactions', tx.id)).toEqual(tx);
  });

  it('la fecha por defecto es hoy en hora local (YYYY-MM-DD)', async () => {
    const tx = await createTransaction(base);
    expect(tx.date).toBe(localDate(new Date()));
  });

  it('respeta una fecha dada', async () => {
    const tx = await createTransaction({ ...base, date: '2026-03-05' });
    expect(tx.date).toBe('2026-03-05');
  });

  it('redondea a centavos y acepta números en texto', async () => {
    expect((await createTransaction({ ...base, amount: 10.456 })).amount).toBe(10.46);
    expect((await createTransaction({ ...base, amount: '25.5' })).amount).toBe(25.5);
  });

  it.each([['abc'], [0], [-5], [''], [NaN], [null], [undefined], [Infinity]])(
    'rechaza el monto %s',
    async (amount) => {
      await expect(createTransaction({ ...base, amount })).rejects.toThrow();
    },
  );

  it('rechaza tipo, billetera, categoría o fecha inválidos', async () => {
    await expect(createTransaction({ ...base, type: 'otro' })).rejects.toThrow();
    await expect(createTransaction({ ...base, wallet_id: undefined })).rejects.toThrow();
    await expect(createTransaction({ ...base, category_id: undefined })).rejects.toThrow();
    await expect(createTransaction({ ...base, date: '5/3/2026' })).rejects.toThrow();
  });
});

describe('consultas', () => {
  beforeEach(async () => {
    await createTransaction({ ...base, date: '2026-12-31', amount: 1 });
    await createTransaction({ ...base, date: '2027-01-01', amount: 2 });
    await createTransaction({
      ...base,
      date: '2026-12-15',
      amount: 3,
      wallet_id: WALLET_IDS.Academia,
      category_id: '33333333-3333-3333-3333-000000000008',
    });
    await createTransaction({ ...base, date: '2026-11-30', amount: 4 });
  });

  it('getTransactions ordena por fecha descendente', async () => {
    const out = await getTransactions();
    expect(out.map((t) => t.date)).toEqual(['2027-01-01', '2026-12-31', '2026-12-15', '2026-11-30']);
  });

  it('filtra por billetera, categoría y rango inclusivo', async () => {
    expect(await getTransactions({ wallet_id: WALLET_IDS.Academia })).toHaveLength(1);
    expect(
      await getTransactions({ category_id: '33333333-3333-3333-3333-000000000008' }),
    ).toHaveLength(1);
    const rango = await getTransactions({ from: '2026-12-15', to: '2026-12-31' });
    expect(rango.map((t) => t.date)).toEqual(['2026-12-31', '2026-12-15']);
  });

  it('getTransactionsByMonth de diciembre no incluye enero', async () => {
    const out = await getTransactionsByMonth(2026, 12);
    expect(out.map((t) => t.date)).toEqual(['2026-12-31', '2026-12-15']);
  });

  it('getTransactionsByMonth acepta filtro de billetera', async () => {
    const out = await getTransactionsByMonth(2026, 12, WALLET_IDS.Academia);
    expect(out).toHaveLength(1);
    expect(out[0].amount).toBe(3);
  });

  it('deleteTransaction borra el registro', async () => {
    const [primero] = await getTransactions();
    await deleteTransaction(primero.id);
    expect(await dbGet('transactions', primero.id)).toBeUndefined();
    expect(await getTransactions()).toHaveLength(3);
  });
});
