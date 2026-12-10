import { dbPut, dbPutMany, dbGet, dbGetAll, dbDelete, dbGetUnsynced, dbMarkSynced } from '../js/db.js';

describe('db', () => {
  it('dbPutMany guarda muchos registros en una sola transacción', async () => {
    const recs = Array.from({ length: 50 }, (_, i) => ({ id: `r${i}` }));
    await dbPutMany('transactions', recs);
    expect(await dbGetAll('transactions')).toHaveLength(50);
    await dbPutMany('transactions', []); // vacío no rompe
    expect(await dbGetAll('transactions')).toHaveLength(50);
  });

  it('dbPut devuelve el id y dbGet recupera el registro', async () => {
    const id = await dbPut('transactions', { id: 'a', amount: 5 });
    expect(id).toBe('a');
    expect(await dbGet('transactions', 'a')).toEqual({ id: 'a', amount: 5 });
  });

  it('dbGet de un id inexistente devuelve undefined', async () => {
    expect(await dbGet('transactions', 'nope')).toBeUndefined();
  });

  it('dbPut reemplaza el registro con el mismo id', async () => {
    await dbPut('wallets', { id: 'w', name: 'Uno' });
    await dbPut('wallets', { id: 'w', name: 'Dos' });
    expect(await dbGetAll('wallets')).toEqual([{ id: 'w', name: 'Dos' }]);
  });

  it('dbGetAll devuelve todo el store y los stores son independientes', async () => {
    await dbPut('categories', { id: 'c1' });
    await dbPut('categories', { id: 'c2' });
    await dbPut('wallets', { id: 'w1' });
    expect(await dbGetAll('categories')).toHaveLength(2);
    expect(await dbGetAll('wallets')).toHaveLength(1);
  });

  it('dbDelete borra el registro', async () => {
    await dbPut('transactions', { id: 'a' });
    await dbDelete('transactions', 'a');
    expect(await dbGetAll('transactions')).toEqual([]);
  });

  it('dbGetUnsynced solo devuelve is_synced === false', async () => {
    await dbPut('transactions', { id: 'a', is_synced: false });
    await dbPut('transactions', { id: 'b', is_synced: true });
    await dbPut('transactions', { id: 'c' });
    const out = await dbGetUnsynced('transactions');
    expect(out.map((r) => r.id)).toEqual(['a']);
  });

  it('dbMarkSynced marca el registro y conserva sus campos', async () => {
    await dbPut('transactions', { id: 'a', is_synced: false, amount: 9 });
    await dbMarkSynced('transactions', 'a');
    expect(await dbGet('transactions', 'a')).toEqual({ id: 'a', is_synced: true, amount: 9 });
  });

  it('dbMarkSynced no crea registros si el id ya no existe', async () => {
    await dbMarkSynced('transactions', 'fantasma');
    expect(await dbGetAll('transactions')).toEqual([]);
  });
});
