import { dbGetAll, dbPut } from './db.js';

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

export async function getCategoriesByWallet(walletId) {
  return (await dbGetAll('categories')).filter((c) => c.wallet_id === walletId);
}

export async function getCategoriesByType(walletId, type) {
  return (await getCategoriesByWallet(walletId)).filter((c) => c.type === type);
}
