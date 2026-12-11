import { seedCategories, SEED_CATEGORIES, WALLET_IDS, addCategory, deleteCategory, getCategoriesByType, getCategoriesByWallet } from '../js/categories.js';
import { createTransaction, getTransactions } from '../js/transactions.js';
import { setBudget, getBudgets, budgetLevel, budgetAlertFor } from '../js/budgets.js';
import { dbGetAll } from '../js/db.js';
import { sumAmount } from '../js/entry.js';
import { getScope, setScope, getTheme, setTheme, getAlert, setAlert } from '../js/prefs.js';

const P = WALLET_IDS.Personal;
const COMIDA = SEED_CATEGORIES[23].id;
beforeEach(async () => {
  localStorage.clear();
  await seedCategories();
});

describe('agregar categorías', () => {
  it('crea una categoría propia pendiente de enviar y la lista en su libro y tipo', async () => {
    const c = await addCategory({ walletId: P, type: 'expense', name: '  Mascotas  ', icon: '🐶' });
    expect(c).toMatchObject({ name: 'Mascotas', wallet_id: P, type: 'expense', icon: '🐶', is_synced: false, custom: true });
    expect((await getCategoriesByType(P, 'expense')).map((x) => x.id)).toContain(c.id);
    expect((await getCategoriesByType(WALLET_IDS.Academia, 'expense')).map((x) => x.id)).not.toContain(c.id);
  });

  it('rechaza nombre vacío, largo, repetido (sin distinguir mayúsculas) y tipo inválido', async () => {
    await expect(addCategory({ walletId: P, type: 'expense', name: ' ' })).rejects.toThrow('Escribe un nombre.');
    await expect(addCategory({ walletId: P, type: 'expense', name: 'x'.repeat(31) })).rejects.toThrow('Máximo 30');
    await expect(addCategory({ walletId: P, type: 'expense', name: 'comida' })).rejects.toThrow('Ya existe');
    await expect(addCategory({ walletId: P, type: 'otro', name: 'Algo' })).rejects.toThrow('Tipo inválido');
  });
});

describe('eliminar categorías', () => {
  it('una propia se borra de verdad y sus movimientos pasan a Otros, pendientes de enviar', async () => {
    const c = await addCategory({ walletId: P, type: 'expense', name: 'Mascotas' });
    const tx = await createTransaction({ wallet_id: P, category_id: c.id, type: 'expense', amount: 20 });
    await setBudget(c.id, 100);
    const r = await deleteCategory(c.id);
    expect(r.moved).toBe(1);
    expect(r.target.name).toBe('Otros');
    expect((await dbGetAll('categories')).some((x) => x.id === c.id)).toBe(false);
    expect((await getBudgets()).has(c.id)).toBe(false);
    const [moved] = (await getTransactions({ wallet_id: P })).filter((t) => t.id === tx.id);
    expect(moved).toMatchObject({ category_id: r.target.id, is_synced: false });
  });

  it('una de fábrica solo se oculta y no vuelve aunque la sincronización la traiga otra vez', async () => {
    await deleteCategory(COMIDA);
    expect((await getCategoriesByWallet(P)).some((x) => x.id === COMIDA)).toBe(false);
    await seedCategories(); // lo que haría syncFromServer: poner de nuevo la fila
    expect((await getCategoriesByWallet(P)).some((x) => x.id === COMIDA)).toBe(false);
  });

  it('siempre queda al menos una categoría por tipo', async () => {
    const rows = await getCategoriesByType(WALLET_IDS.Academia, 'income');
    for (const c of rows.slice(1)) await deleteCategory(c.id);
    await expect(deleteCategory(rows[0].id)).rejects.toThrow('al menos una');
  });
});

describe('límites y avisos', () => {
  it('budgetLevel respeta el umbral elegido', () => {
    expect(budgetLevel(10, undefined)).toBeNull();
    expect(budgetLevel(59, 100)).toBe('');
    expect(budgetLevel(60, 100)).toBe('warn');
    expect(budgetLevel(100, 100)).toBe('over');
    expect(budgetLevel(60, 100, 0.75)).toBe('');
  });

  it('avisa solo cuando el gasto cruza el umbral o el límite', async () => {
    await setBudget(COMIDA, 100);
    const a = await createTransaction({ wallet_id: P, category_id: COMIDA, type: 'expense', amount: 50 });
    expect(await budgetAlertFor(a)).toBeNull();
    const b = await createTransaction({ wallet_id: P, category_id: COMIDA, type: 'expense', amount: 15 });
    expect((await budgetAlertFor(b)).level).toBe('warn');
    const c = await createTransaction({ wallet_id: P, category_id: COMIDA, type: 'expense', amount: 5 });
    expect(await budgetAlertFor(c)).toBeNull(); // ya estaba en alerta
    const d = await createTransaction({ wallet_id: P, category_id: COMIDA, type: 'expense', amount: 40 });
    expect((await budgetAlertFor(d)).text).toContain('superaste');
  });
});

describe('teclado con suma y preferencias', () => {
  it('sumAmount suma sumandos y rechaza los inválidos', () => {
    expect(sumAmount('100+50.5+0.25')).toBe(150.75);
    expect(sumAmount('0.1+0.2')).toBe(0.3);
    expect(sumAmount('')).toBeNull();
    expect(sumAmount('5+x')).toBeNull();
  });

  it('libro, tema y alerta se guardan y validan', () => {
    expect(getScope()).toBe('Personal');
    setScope('Academia');
    expect(getScope()).toBe('Academia');
    setScope('Otro');
    expect(getScope()).toBe('Academia');
    setTheme('light');
    expect(getTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    setTheme('rosa');
    expect(getTheme()).toBe('light');
    expect(getAlert()).toBe(0.6);
    setAlert(0.75);
    expect(getAlert()).toBe(0.75);
    setAlert(0.1);
    expect(getAlert()).toBe(0.75);
  });
});
