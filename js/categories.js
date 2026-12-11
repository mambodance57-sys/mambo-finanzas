import { dbGet, dbGetAll, dbPut, dbDelete } from './db.js';
import { deleteBudget } from './budgets.js';

export const WALLET_IDS = {
  Personal: '11111111-1111-1111-1111-111111111111',
  Academia: '22222222-2222-2222-2222-222222222222',
};

export const WALLETS = [
  { id: WALLET_IDS.Personal, name: 'Personal', color: '#3b82f6', icon: '👤' },
  { id: WALLET_IDS.Academia, name: 'Academia', color: '#a78bfa', icon: '💃' },
];

// [billetera, tipo, fijo, nombre, icono]. El orden define el id (fila 1..28) y
// debe coincidir con supabase/migration.sql (lo verifica tests/migration.test.js).
const ROWS = [
  ['Academia', 'income', 0, 'Paquetes mensuales', '🎟️'],
  ['Academia', 'income', 0, 'Clases privadas', '🧑‍🏫'],
  ['Academia', 'income', 0, 'Clase de prueba', '🙋'],
  ['Academia', 'income', 0, 'Inscripciones', '📝'],
  ['Academia', 'income', 0, 'Coreografía de boda', '💍'],
  ['Academia', 'income', 0, 'Talleres', '🎓'],
  ['Academia', 'income', 0, 'Cupones', '🎫'],
  ['Academia', 'expense', 1, 'Renta de local', '🏢'],
  ['Academia', 'expense', 1, 'Pago maestros', '👩‍🏫'],
  ['Academia', 'expense', 1, 'Herramientas (Claude/WhatsApp)', '🧰'],
  ['Academia', 'expense', 0, 'Publicidad', '📣'],
  ['Academia', 'expense', 0, 'Material de clase', '🎶'],
  ['Academia', 'expense', 0, 'Transporte academia', '🚌'],
  ['Personal', 'income', 0, 'Shows', '🎤'],
  ['Personal', 'income', 0, 'Eventos externos', '🎉'],
  ['Personal', 'income', 0, 'Talleres personales', '🎓'],
  ['Personal', 'income', 0, 'Clases de redes', '📱'],
  ['Personal', 'income', 0, 'Fotografía', '📷'],
  ['Personal', 'income', 0, 'Reventa', '🔁'],
  ['Personal', 'income', 0, 'Otros', '➕'],
  ['Personal', 'expense', 1, 'Renta apartamento', '🏠'],
  ['Personal', 'expense', 1, 'Pagos de IAs', '🤖'],
  ['Personal', 'expense', 1, 'Deudas', '💳'],
  ['Personal', 'expense', 0, 'Comida', '🍽️'],
  ['Personal', 'expense', 0, 'Transporte', '🚗'],
  ['Personal', 'expense', 0, 'Gastos hormiga', '🐜'],
  ['Personal', 'expense', 0, 'Moto', '🏍️'],
  ['Personal', 'expense', 0, 'Otros', '➖'],
];

export const SEED_CATEGORIES = ROWS.map(([wallet, type, fixed, name, icon], i) => ({
  id: `33333333-3333-3333-3333-${String(i + 1).padStart(12, '0')}`,
  wallet_id: WALLET_IDS[wallet],
  name,
  type,
  icon,
  is_fixed: Boolean(fixed),
}));

// Siembra local para poder registrar sin conexión desde el primer uso.
export async function seedCategories() {
  if (!(await dbGetAll('wallets')).length) for (const w of WALLETS) await dbPut('wallets', w);
  if (!(await dbGetAll('categories')).length) for (const c of SEED_CATEGORIES) await dbPut('categories', c);
}

// Las categorías de fábrica no se pueden borrar en el servidor (es un catálogo compartido): "eliminar" las oculta en este dispositivo.
const HIDDEN_KEY = 'mf.hiddenCats';
const hiddenIds = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
};

export async function getCategoriesByWallet(walletId) {
  const hidden = hiddenIds();
  return (await dbGetAll('categories')).filter((c) => c.wallet_id === walletId && !hidden.has(c.id));
}

export async function getCategoriesByType(walletId, type) {
  return (await getCategoriesByWallet(walletId)).filter((c) => c.type === type);
}

// Crea una categoría propia. Queda pendiente de enviar (is_synced: false) hasta que el servidor las acepte.
export async function addCategory({ walletId, type, name, icon }) {
  const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Escribe un nombre.');
  if (clean.length > 30) throw new Error('Máximo 30 letras.');
  if (!WALLETS.some((w) => w.id === walletId)) throw new Error('Libro inválido.');
  if (type !== 'income' && type !== 'expense') throw new Error('Tipo inválido.');
  if ((await getCategoriesByType(walletId, type)).some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
    throw new Error('Ya existe esa categoría.');
  }
  const cat = { id: crypto.randomUUID(), wallet_id: walletId, name: clean, type, icon: icon || '🏷️', is_fixed: false, is_synced: false, custom: true };
  await dbPut('categories', cat);
  return cat;
}

// Los movimientos de la categoría pasan a "Otros" (o a la primera que quede) y se vuelven a enviar. Siempre queda al menos una.
export async function deleteCategory(id) {
  const cat = await dbGet('categories', id);
  if (!cat) throw new Error('Esa categoría ya no existe.');
  const left = (await getCategoriesByType(cat.wallet_id, cat.type)).filter((c) => c.id !== id);
  if (!left.length) throw new Error('Debe quedar al menos una categoría.');
  const target = left.find((c) => c.name === 'Otros') ?? left[0];
  const moved = (await dbGetAll('transactions')).filter((t) => t.category_id === id);
  for (const t of moved) await dbPut('transactions', { ...t, category_id: target.id, is_synced: false });
  await deleteBudget(id);
  if (cat.custom) await dbDelete('categories', id);
  else localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenIds(), id]));
  return { moved: moved.length, target };
}
