import {
  WALLET_IDS,
  SEED_CATEGORIES,
  seedCategories,
  getCategoriesByWallet,
  getCategoriesByType,
} from '../js/categories.js';
import { dbGetAll, dbPut } from '../js/db.js';

describe('categories', () => {
  it('WALLET_IDS tiene los ids fijos', () => {
    expect(WALLET_IDS.Personal).toBe('11111111-1111-1111-1111-111111111111');
    expect(WALLET_IDS.Academia).toBe('22222222-2222-2222-2222-222222222222');
  });

  it('hay 28 categorías con ids fijos 33333333-…-<fila de 12 dígitos>', () => {
    expect(SEED_CATEGORIES).toHaveLength(28);
    SEED_CATEGORIES.forEach((c, i) => {
      expect(c.id).toBe(`33333333-3333-3333-3333-${String(i + 1).padStart(12, '0')}`);
    });
    expect(new Set(SEED_CATEGORIES.map((c) => c.id)).size).toBe(28);
  });

  it('no repite (billetera, nombre, tipo)', () => {
    const keys = SEED_CATEGORIES.map((c) => [c.wallet_id, c.name, c.type].join('|'));
    expect(new Set(keys).size).toBe(28);
  });

  it('respeta el orden y los fijos del enunciado', () => {
    const names = SEED_CATEGORIES.map((c) => c.name);
    expect(names[0]).toBe('Paquetes mensuales');
    expect(names[6]).toBe('Cupones');
    expect(names[7]).toBe('Renta de local');
    expect(names[13]).toBe('Shows');
    expect(names[27]).toBe('Otros');
    const fixed = SEED_CATEGORIES.filter((c) => c.is_fixed).map((c) => c.name);
    expect(fixed).toEqual([
      'Renta de local',
      'Pago maestros',
      'Herramientas (Claude/WhatsApp)',
      'Renta apartamento',
      'Pagos de IAs',
      'Deudas',
    ]);
  });

  it('seedCategories siembra billeteras y categorías', async () => {
    await seedCategories();
    expect(await dbGetAll('categories')).toHaveLength(28);
    const wallets = await dbGetAll('wallets');
    expect(wallets.map((w) => w.name).sort()).toEqual(['Academia', 'Personal']);
  });

  it('seedCategories es idempotente', async () => {
    await seedCategories();
    await seedCategories();
    expect(await dbGetAll('categories')).toHaveLength(28);
  });

  it('seedCategories no toca un store que ya tiene datos', async () => {
    await dbPut('categories', { id: 'x', wallet_id: 'w', name: 'Propia', type: 'expense' });
    await seedCategories();
    expect(await dbGetAll('categories')).toHaveLength(1);
  });

  it('getCategoriesByWallet filtra por billetera', async () => {
    await seedCategories();
    expect(await getCategoriesByWallet(WALLET_IDS.Academia)).toHaveLength(13);
    expect(await getCategoriesByWallet(WALLET_IDS.Personal)).toHaveLength(15);
  });

  it('getCategoriesByType filtra por billetera y tipo', async () => {
    await seedCategories();
    const gastos = await getCategoriesByType(WALLET_IDS.Academia, 'expense');
    expect(gastos).toHaveLength(6);
    expect(gastos.every((c) => c.type === 'expense')).toBe(true);
    expect(await getCategoriesByType(WALLET_IDS.Personal, 'income')).toHaveLength(7);
    expect(await getCategoriesByType(WALLET_IDS.Personal, 'expense')).toHaveLength(8);
  });
});
