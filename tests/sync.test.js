import { isOnline, syncToServer, syncFromServer, startAutoSync } from '../js/sync.js';
import { dbPut, dbGet, dbGetAll } from '../js/db.js';

const h = vi.hoisted(() => ({ sb: null, user: { id: 'u1' }, upload: null }));
vi.mock('../js/supabase.js', () => ({
  getSupabase: async () => h.sb,
  getUser: async () => h.user,
}));
vi.mock('../js/photos.js', () => ({ uploadReceipt: (...a) => h.upload(...a) }));

// Cliente falso: upsert registra filas; select devuelve tablas, con order().range() para paginar.
function fakeClient({ tables = {}, upsert = async () => ({ error: null }) } = {}) {
  const calls = { upserts: [], ranges: [] };
  return {
    calls,
    from(table) {
      return {
        upsert: async (row) => {
          calls.upserts.push(row);
          return upsert(row);
        },
        select: () => {
          const rows = tables[table] ?? [];
          const q = {
            order: () => q,
            range: (a, b) => {
              calls.ranges.push([a, b]);
              return Promise.resolve({ data: rows.slice(a, b + 1), error: null });
            },
            then: (res, rej) => Promise.resolve({ data: rows, error: null }).then(res, rej),
          };
          return q;
        },
      };
    },
  };
}

const tx = (id, over = {}) => ({
  id,
  wallet_id: 'w',
  category_id: 'c',
  type: 'expense',
  amount: 10,
  description: '',
  date: '2026-12-01',
  receipt_url: null,
  created_at: '2026-12-01T10:00:00.000Z',
  is_synced: false,
  ...over,
});

beforeEach(() => {
  h.sb = fakeClient();
  h.user = { id: 'u1' };
  h.upload = vi.fn(async (blob, id) => `u1/${id}.jpg`);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe('isOnline', () => {
  it('refleja navigator.onLine', () => {
    expect(isOnline()).toBe(true);
    navigator.onLine; // eslint-disable-line no-unused-expressions
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(isOnline()).toBe(false);
  });
});

describe('syncToServer', () => {
  it('envía lo pendiente sin is_synced ni _pendingPhoto y lo marca sincronizado', async () => {
    await dbPut('transactions', tx('a'));
    await dbPut('transactions', tx('b', { is_synced: true }));
    const r = await syncToServer();
    expect(r).toEqual({ synced: 1, failed: 0 });
    expect(h.sb.calls.upserts).toHaveLength(1);
    expect(h.sb.calls.upserts[0]).not.toHaveProperty('is_synced');
    expect(h.sb.calls.upserts[0]).not.toHaveProperty('_pendingPhoto');
    expect(h.sb.calls.upserts[0].id).toBe('a');
    expect((await dbGet('transactions', 'a')).is_synced).toBe(true);
  });

  it('si el servidor rechaza una fila no la marca y sigue con las demás', async () => {
    h.sb = fakeClient({ upsert: async (row) => ({ error: row.id === 'a' ? { message: 'RLS' } : null }) });
    await dbPut('transactions', tx('a'));
    await dbPut('transactions', tx('b'));
    expect(await syncToServer()).toEqual({ synced: 1, failed: 1 });
    expect((await dbGet('transactions', 'a')).is_synced).toBe(false);
    expect((await dbGet('transactions', 'b')).is_synced).toBe(true);
  });

  it('un error de red cuenta como fallo, no rompe', async () => {
    h.sb = fakeClient({ upsert: async () => Promise.reject(new TypeError('Failed to fetch')) });
    await dbPut('transactions', tx('a'));
    expect(await syncToServer()).toEqual({ synced: 0, failed: 1 });
    expect((await dbGet('transactions', 'a')).is_synced).toBe(false);
  });

  it('sube primero la foto pendiente y guarda la ruta como receipt_url', async () => {
    await dbPut('transactions', tx('a', { _pendingPhoto: 'BLOB' }));
    expect(await syncToServer()).toEqual({ synced: 1, failed: 0 });
    expect(h.upload).toHaveBeenCalledWith('BLOB', 'a');
    expect(h.sb.calls.upserts[0].receipt_url).toBe('u1/a.jpg');
    expect(h.sb.calls.upserts[0]).not.toHaveProperty('_pendingPhoto');
    const local = await dbGet('transactions', 'a');
    expect(local.receipt_url).toBe('u1/a.jpg');
    expect(local).not.toHaveProperty('_pendingPhoto');
  });

  it('si falla la foto no envía la fila y conserva la foto para reintentar', async () => {
    h.upload = vi.fn(async () => Promise.reject(new Error('Storage caído')));
    await dbPut('transactions', tx('a', { _pendingPhoto: 'BLOB' }));
    expect(await syncToServer()).toEqual({ synced: 0, failed: 1 });
    expect(h.sb.calls.upserts).toHaveLength(0);
    expect((await dbGet('transactions', 'a'))._pendingPhoto).toBe('BLOB');
  });

  it('una sola ejecución a la vez: las llamadas simultáneas comparten la promesa', async () => {
    await dbPut('transactions', tx('a'));
    const p1 = syncToServer();
    const p2 = syncToServer();
    expect(p2).toBe(p1);
    await p1;
    expect(h.sb.calls.upserts).toHaveLength(1);
    await dbPut('transactions', tx('b'));
    expect(await syncToServer()).toEqual({ synced: 1, failed: 0 });
  });

  it('sin conexión no hace nada', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await dbPut('transactions', tx('a'));
    expect(await syncToServer()).toEqual({ synced: 0, failed: 0 });
    expect(h.sb.calls.upserts).toHaveLength(0);
  });

  it('sin sesión no intenta subir', async () => {
    h.user = null;
    await dbPut('transactions', tx('a'));
    expect(await syncToServer()).toEqual({ synced: 0, failed: 0 });
    expect(h.sb.calls.upserts).toHaveLength(0);
  });
});

describe('syncFromServer', () => {
  it('descarga billeteras, categorías y transacciones como sincronizadas', async () => {
    h.sb = fakeClient({
      tables: {
        wallets: [{ id: 'w', name: 'Personal' }],
        categories: [{ id: 'c', name: 'Comida' }],
        transactions: [tx('a', { is_synced: undefined }), tx('b')],
      },
    });
    expect(await syncFromServer()).toBe(2);
    expect(await dbGetAll('wallets')).toHaveLength(1);
    expect(await dbGetAll('categories')).toHaveLength(1);
    expect((await dbGet('transactions', 'a')).is_synced).toBe(true);
  });

  it('pagina de 1000 en 1000 (más de 2000 filas)', async () => {
    const rows = Array.from({ length: 2001 }, (_, i) => tx(`t${String(i).padStart(5, '0')}`));
    h.sb = fakeClient({ tables: { transactions: rows } });
    expect(await syncFromServer()).toBe(2001);
    expect(h.sb.calls.ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(await dbGetAll('transactions')).toHaveLength(2001);
  });

  it('con exactamente 1000 filas pide una segunda página vacía y termina', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => tx(`t${i}`));
    h.sb = fakeClient({ tables: { transactions: rows } });
    expect(await syncFromServer()).toBe(1000);
    expect(h.sb.calls.ranges).toEqual([[0, 999], [1000, 1999]]);
  });

  it('no pisa ediciones locales sin sincronizar', async () => {
    await dbPut('transactions', tx('a', { amount: 99, is_synced: false }));
    await dbPut('transactions', tx('b', { amount: 1, is_synced: true }));
    h.sb = fakeClient({ tables: { transactions: [tx('a', { amount: 10 }), tx('b', { amount: 2 })] } });
    await syncFromServer();
    expect((await dbGet('transactions', 'a')).amount).toBe(99);
    expect((await dbGet('transactions', 'a')).is_synced).toBe(false);
    expect((await dbGet('transactions', 'b')).amount).toBe(2);
  });

  it('propaga el error si el servidor falla', async () => {
    h.sb = {
      from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: null, error: new Error('boom') }) }), then: (r) => r({ data: [], error: null }) }) }),
    };
    await expect(syncFromServer()).rejects.toThrow('boom');
  });
});

describe('startAutoSync', () => {
  it('sincroniza cuando vuelve la conexión', async () => {
    await dbPut('transactions', tx('a'));
    startAutoSync();
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(h.sb.calls.upserts).toHaveLength(1));
  });
});
