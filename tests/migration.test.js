// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { SEED_CATEGORIES, WALLETS, WALLET_IDS } from '../js/categories.js';

const SQL = readFileSync(new URL('../supabase/migration.sql', import.meta.url), 'utf8');
const A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const CAT = SEED_CATEGORIES[23].id; // Comida (Personal, gasto)

// Lo mínimo de Supabase que la migración necesita: roles, auth.uid(), storage.
const SUPABASE_MOCK = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)] $$;
  grant usage on schema auth, storage to anon, authenticated;
  grant select, insert, update on storage.objects to authenticated;
  grant select on storage.buckets to authenticated;
  insert into auth.users values ('${A}'), ('${B}');
`;

let db;
let bucketTrasPrimeraEjecucion;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_MOCK);
  await db.exec(SQL);
  // Se lee antes de que otras pruebas re-ejecuten el script (que corregiría el bucket).
  bucketTrasPrimeraEjecucion = (
    await db.query(`select public, file_size_limit::int l, allowed_mime_types m from storage.buckets where id = 'receipts'`)
  ).rows;
}, 60000);
afterAll(() => db?.close());

// Ejecuta fn como un usuario autenticado (o anon) y siempre vuelve a superusuario.
async function as(uid, fn, role = 'authenticated') {
  await db.exec(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const insertTx = (extra = '', cat = CAT, amount = 10) =>
  db.exec(`insert into public.transactions (id, ${extra ? 'user_id, ' : ''}wallet_id, category_id, type, amount, date)
    values (gen_random_uuid(), ${extra ? `'${extra}', ` : ''}'${WALLET_IDS.Personal}', '${cat}', 'expense', ${amount}, '2026-12-01')`);

describe('siembra', () => {
  it('crea las 2 billeteras con ids fijos', async () => {
    const { rows } = await db.query('select id, name, color, icon from public.wallets order by name');
    expect(rows).toEqual([...WALLETS].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name, color, icon }) => ({ id, name, color, icon })));
  });

  it('crea las 28 categorías idénticas a SEED_CATEGORIES (ids incluidos)', async () => {
    const { rows } = await db.query('select id, wallet_id, name, type, icon, is_fixed from public.categories order by id');
    expect(rows).toHaveLength(28);
    expect(rows).toEqual([...SEED_CATEGORIES].sort((a, b) => a.id.localeCompare(b.id)));
  });

  it('se puede ejecutar dos veces sin duplicar', async () => {
    await db.exec(SQL);
    expect((await db.query('select count(*)::int n from public.categories')).rows[0].n).toBe(28);
    expect((await db.query('select count(*)::int n from public.wallets')).rows[0].n).toBe(2);
  });
});

describe('transactions', () => {
  afterEach(() => db.exec('delete from public.transactions'));

  it('user_id toma auth.uid() por defecto', async () => {
    await as(A, () => insertTx());
    const { rows } = await db.query('select user_id from public.transactions');
    expect(rows).toEqual([{ user_id: A }]);
  });

  it('rechaza montos <= 0, tipos inválidos y categorías inexistentes', async () => {
    await expect(as(A, () => insertTx('', CAT, 0))).rejects.toThrow(/check/i);
    await expect(as(A, () => insertTx('', CAT, -3))).rejects.toThrow(/check/i);
    await expect(
      as(A, () => db.exec(`insert into public.transactions (id, wallet_id, category_id, type, amount, date)
        values (gen_random_uuid(), '${WALLET_IDS.Personal}', '${CAT}', 'otro', 5, '2026-12-01')`)),
    ).rejects.toThrow(/check/i);
    await expect(as(A, () => insertTx('', '99999999-9999-9999-9999-999999999999'))).rejects.toThrow(/foreign key/i);
  });

  it('guarda con precisión de centavos', async () => {
    await as(A, () => insertTx('', CAT, 10.456));
    expect((await db.query('select amount::text a from public.transactions')).rows[0].a).toBe('10.46');
  });

  it('RLS: cada usuario solo ve, cambia y borra lo suyo', async () => {
    await as(A, () => insertTx());
    expect(await as(B, async () => (await db.query('select * from public.transactions')).rows)).toHaveLength(0);
    expect(await as(A, async () => (await db.query('select * from public.transactions')).rows)).toHaveLength(1);
    const upd = await as(B, () => db.query(`update public.transactions set amount = 1`));
    expect(upd.affectedRows).toBe(0);
    const del = await as(B, () => db.query('delete from public.transactions'));
    expect(del.affectedRows).toBe(0);
  });

  it('RLS: no se puede insertar a nombre de otro usuario', async () => {
    await expect(as(B, () => insertTx(A))).rejects.toThrow(/row-level security/i);
  });

  describe('upsert (así sube la app: reintentar debe ser seguro)', () => {
    const ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
    const upsert = (amount) =>
      db.exec(`insert into public.transactions (id, wallet_id, category_id, type, amount, date)
        values ('${ID}', '${WALLET_IDS.Personal}', '${CAT}', 'expense', ${amount}, '2026-12-01')
        on conflict (id) do update set amount = excluded.amount`);

    it('el dueño puede reenviar la misma fila sin duplicarla', async () => {
      await as(A, () => upsert(10));
      await as(A, () => upsert(12));
      const { rows } = await db.query('select amount::float a, user_id from public.transactions');
      expect(rows).toEqual([{ a: 12, user_id: A }]);
    });

    it('otro usuario no puede pisar un id ajeno', async () => {
      await as(A, () => upsert(10));
      await expect(as(B, () => upsert(999))).rejects.toThrow(/row-level security/i);
      expect((await db.query('select amount::float a from public.transactions')).rows).toEqual([{ a: 10 }]);
    });
  });

  it('anon no ve nada', async () => {
    await expect(as('', () => db.query('select * from public.transactions'), 'anon')).rejects.toThrow(/permission denied/i);
  });
});

describe('wallets y categories (solo lectura para authenticated)', () => {
  it('authenticated puede leer', async () => {
    expect(await as(A, async () => (await db.query('select * from public.categories')).rows)).toHaveLength(28);
    expect(await as(A, async () => (await db.query('select * from public.wallets')).rows)).toHaveLength(2);
  });

  it('authenticated no puede escribir', async () => {
    await expect(as(A, () => db.exec(`update public.categories set name = 'x'`))).rejects.toThrow(/permission denied/i);
    await expect(as(A, () => db.exec(`delete from public.wallets`))).rejects.toThrow(/permission denied/i);
    await expect(
      as(A, () => db.exec(`insert into public.wallets (id, name, color, icon) values (gen_random_uuid(), 'Personal', '#fff', 'x')`)),
    ).rejects.toThrow(/permission denied/i);
  });

  it('anon no puede leer', async () => {
    await expect(as('', () => db.query('select * from public.categories'), 'anon')).rejects.toThrow(/permission denied/i);
  });

  it('RLS está activo en las tres tablas', async () => {
    const { rows } = await db.query(
      `select relname from pg_class where relname in ('wallets','categories','transactions') and relrowsecurity`,
    );
    expect(rows).toHaveLength(3);
  });
});

describe('Storage: bucket receipts', () => {
  const putObj = (uid, name) =>
    as(uid, () => db.exec(`insert into storage.objects (bucket_id, name) values ('receipts', '${name}')`));
  afterEach(() => db.exec('delete from storage.objects'));

  it('es privado, de 5 MB y solo image/jpeg', async () => {
    expect(bucketTrasPrimeraEjecucion).toEqual([{ public: false, l: 5 * 1024 * 1024, m: ['image/jpeg'] }]);
  });

  it('tiene políticas de insert, select y update', async () => {
    const { rows } = await db.query(`select cmd from pg_policies where schemaname = 'storage' and tablename = 'objects'`);
    expect(rows.map((r) => r.cmd).sort()).toEqual(['INSERT', 'SELECT', 'UPDATE']);
  });

  it('cada usuario solo sube a su carpeta {user_id}/…', async () => {
    await putObj(A, `${A}/tx1.jpg`);
    await expect(putObj(A, `${B}/tx1.jpg`)).rejects.toThrow(/row-level security/i);
    await expect(putObj(A, 'suelto.jpg')).rejects.toThrow(/row-level security/i);
  });

  it('solo ve y reemplaza (upsert) sus propios archivos', async () => {
    await putObj(A, `${A}/a.jpg`);
    await db.exec(`insert into storage.objects (bucket_id, name) values ('receipts', '${B}/b.jpg')`);
    const visibles = await as(A, async () => (await db.query('select name from storage.objects')).rows);
    expect(visibles).toEqual([{ name: `${A}/a.jpg` }]);
    const own = await as(A, () => db.query(`update storage.objects set owner = '${A}' where name = '${A}/a.jpg'`));
    expect(own.affectedRows).toBe(1);
    const other = await as(A, () => db.query(`update storage.objects set owner = '${A}' where name = '${B}/b.jpg'`));
    expect(other.affectedRows).toBe(0);
  });
});
