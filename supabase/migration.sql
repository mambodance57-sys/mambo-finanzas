-- MamboFinanzas · esquema inicial de Supabase.
-- Se puede ejecutar más de una vez (es idempotente). NO se ha aplicado a ningún proyecto.
-- Pégalo en el SQL Editor de Supabase o aplícalo con la CLI cuando lo autorices.

-- ───────────── Tablas ─────────────
create table if not exists public.wallets (
  id    uuid primary key,
  name  text not null unique check (name in ('Personal', 'Academia')),
  color text not null,
  icon  text not null
);

create table if not exists public.categories (
  id        uuid primary key,
  wallet_id uuid not null references public.wallets (id),
  name      text not null,
  type      text not null check (type in ('income', 'expense')),
  icon      text not null,
  is_fixed  boolean not null default false,
  unique (wallet_id, name, type)
);

create table if not exists public.transactions (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  wallet_id   uuid not null references public.wallets (id),
  category_id uuid not null references public.categories (id),
  type        text not null check (type in ('income', 'expense')),
  amount      numeric(12, 2) not null check (amount > 0),
  description text not null default '',
  date        date not null,
  receipt_url text,           -- ruta dentro del bucket privado "receipts": {user_id}/{id}.jpg
  created_at  timestamptz not null default now()
);

create index if not exists transactions_user_date_idx on public.transactions (user_id, date);

-- ───────────── Permisos y RLS ─────────────
alter table public.wallets      enable row level security;
alter table public.categories   enable row level security;
alter table public.transactions enable row level security;

revoke all on public.wallets, public.categories, public.transactions from anon;
revoke insert, update, delete, truncate on public.wallets, public.categories from authenticated;
grant select on public.wallets, public.categories to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;

drop policy if exists wallets_select on public.wallets;
create policy wallets_select on public.wallets
  for select to authenticated using (true);

drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories
  for select to authenticated using (true);

drop policy if exists transactions_own on public.transactions;
create policy transactions_own on public.transactions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ───────────── Siembra (ids idénticos a SEED_CATEGORIES en js/categories.js) ─────────────
insert into public.wallets (id, name, color, icon) values
  ('11111111-1111-1111-1111-111111111111', 'Personal', '#3b82f6', '👤'),
  ('22222222-2222-2222-2222-222222222222', 'Academia', '#a78bfa', '💃')
on conflict (id) do nothing;

insert into public.categories (id, wallet_id, name, type, icon, is_fixed) values
  ('33333333-3333-3333-3333-000000000001', '22222222-2222-2222-2222-222222222222', 'Paquetes mensuales', 'income', '🎟️', false),
  ('33333333-3333-3333-3333-000000000002', '22222222-2222-2222-2222-222222222222', 'Clases privadas', 'income', '🧑‍🏫', false),
  ('33333333-3333-3333-3333-000000000003', '22222222-2222-2222-2222-222222222222', 'Clase de prueba', 'income', '🙋', false),
  ('33333333-3333-3333-3333-000000000004', '22222222-2222-2222-2222-222222222222', 'Inscripciones', 'income', '📝', false),
  ('33333333-3333-3333-3333-000000000005', '22222222-2222-2222-2222-222222222222', 'Coreografía de boda', 'income', '💍', false),
  ('33333333-3333-3333-3333-000000000006', '22222222-2222-2222-2222-222222222222', 'Talleres', 'income', '🎓', false),
  ('33333333-3333-3333-3333-000000000007', '22222222-2222-2222-2222-222222222222', 'Cupones', 'income', '🎫', false),
  ('33333333-3333-3333-3333-000000000008', '22222222-2222-2222-2222-222222222222', 'Renta de local', 'expense', '🏢', true),
  ('33333333-3333-3333-3333-000000000009', '22222222-2222-2222-2222-222222222222', 'Pago maestros', 'expense', '👩‍🏫', true),
  ('33333333-3333-3333-3333-000000000010', '22222222-2222-2222-2222-222222222222', 'Herramientas (Claude/WhatsApp)', 'expense', '🧰', true),
  ('33333333-3333-3333-3333-000000000011', '22222222-2222-2222-2222-222222222222', 'Publicidad', 'expense', '📣', false),
  ('33333333-3333-3333-3333-000000000012', '22222222-2222-2222-2222-222222222222', 'Material de clase', 'expense', '🎶', false),
  ('33333333-3333-3333-3333-000000000013', '22222222-2222-2222-2222-222222222222', 'Transporte academia', 'expense', '🚌', false),
  ('33333333-3333-3333-3333-000000000014', '11111111-1111-1111-1111-111111111111', 'Shows', 'income', '🎤', false),
  ('33333333-3333-3333-3333-000000000015', '11111111-1111-1111-1111-111111111111', 'Eventos externos', 'income', '🎉', false),
  ('33333333-3333-3333-3333-000000000016', '11111111-1111-1111-1111-111111111111', 'Talleres personales', 'income', '🎓', false),
  ('33333333-3333-3333-3333-000000000017', '11111111-1111-1111-1111-111111111111', 'Clases de redes', 'income', '📱', false),
  ('33333333-3333-3333-3333-000000000018', '11111111-1111-1111-1111-111111111111', 'Fotografía', 'income', '📷', false),
  ('33333333-3333-3333-3333-000000000019', '11111111-1111-1111-1111-111111111111', 'Reventa', 'income', '🔁', false),
  ('33333333-3333-3333-3333-000000000020', '11111111-1111-1111-1111-111111111111', 'Otros', 'income', '➕', false),
  ('33333333-3333-3333-3333-000000000021', '11111111-1111-1111-1111-111111111111', 'Renta apartamento', 'expense', '🏠', true),
  ('33333333-3333-3333-3333-000000000022', '11111111-1111-1111-1111-111111111111', 'Pagos de IAs', 'expense', '🤖', true),
  ('33333333-3333-3333-3333-000000000023', '11111111-1111-1111-1111-111111111111', 'Deudas', 'expense', '💳', true),
  ('33333333-3333-3333-3333-000000000024', '11111111-1111-1111-1111-111111111111', 'Comida', 'expense', '🍽️', false),
  ('33333333-3333-3333-3333-000000000025', '11111111-1111-1111-1111-111111111111', 'Transporte', 'expense', '🚗', false),
  ('33333333-3333-3333-3333-000000000026', '11111111-1111-1111-1111-111111111111', 'Gastos hormiga', 'expense', '🐜', false),
  ('33333333-3333-3333-3333-000000000027', '11111111-1111-1111-1111-111111111111', 'Moto', 'expense', '🏍️', false),
  ('33333333-3333-3333-3333-000000000028', '11111111-1111-1111-1111-111111111111', 'Otros', 'expense', '➖', false)
on conflict (id) do nothing;

-- ───────────── Storage: recibos ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];

drop policy if exists receipts_insert_own on storage.objects;
create policy receipts_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists receipts_select_own on storage.objects;
create policy receipts_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- La subida usa upsert, que necesita también UPDATE.
drop policy if exists receipts_update_own on storage.objects;
create policy receipts_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select auth.uid())::text);
