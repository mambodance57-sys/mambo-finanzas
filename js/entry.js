import { h } from './dom.js';
import { WALLETS, WALLET_IDS, getCategoriesByType } from './categories.js';
import { createTransaction } from './transactions.js';
import { capturePhoto, compressImage } from './photos.js';
import { localDate } from './format.js';
import { icon } from './icons.js';

const WALLET_KEY = 'mf.wallet';

// "." es el decimal y "," separa miles; una coma seguida de 1-2 dígitos se toma como decimal ("12,5").
// "1,000" = 1000 · "1,000.50" = 1000.5 · "12,5" = 12.5 · "1.2.3" = inválido.
export function parseAmount(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replaceAll(',', ''));
  if (/^(\d+\.?\d*|\.\d+)$/.test(s)) return Number(s);
  if (/^\d+,\d{1,2}$/.test(s)) return Number(s.replace(',', '.'));
  return null;
}

let sheet;
let ui;
let state;
let renderToken = 0;

const savedWallet = () => {
  const name = localStorage.getItem(WALLET_KEY);
  return WALLETS.some((w) => w.name === name) ? name : 'Personal';
};

export function initEntry() {
  sheet = document.getElementById('entry-sheet');
  state = { wallet: savedWallet(), type: 'expense', categoryId: null, photo: null };
  ui = {
    wallets: h('div', { class: 'seg', id: 'entry-wallets' }, WALLETS.map((w) =>
      h('button', { type: 'button', 'data-wallet': w.name, onclick: () => setWallet(w.name) }, w.name))),
    types: h('div', { class: 'seg', id: 'entry-types' }, [['expense', 'Gasto'], ['income', 'Ingreso']].map(([t, label]) =>
      h('button', { type: 'button', 'data-type': t, onclick: () => setType(t) }, label))),
    // inputmode none: el teclado del iPhone no se abre; se usa el teclado de abajo (el físico sigue funcionando)
    amount: h('input', { id: 'entry-amount', inputmode: 'none', placeholder: '0', autocomplete: 'off', 'aria-label': 'Monto en quetzales' }),
    cats: h('div', { id: 'entry-cats', class: 'cat-grid' }),
    desc: h('input', { id: 'entry-desc', placeholder: 'Nota', 'aria-label': 'Nota (opcional)', maxlength: 120, autocomplete: 'off' }),
    date: h('input', { id: 'entry-date', type: 'date', 'aria-label': 'Fecha' }),
    photoLabel: h('span', { class: 'sr-only' }, 'Foto'),
    photo: h('button', { id: 'entry-photo', type: 'button', class: 'ghost', 'aria-pressed': 'false', 'aria-label': 'Foto del recibo', onclick: onPhoto }),
    keypad: h('div', { class: 'keypad', role: 'group', 'aria-label': 'Teclado numérico' },
      ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map((k) =>
        h('button', { type: 'button', class: 'key', 'data-key': k, 'aria-label': k === 'back' ? 'Borrar' : k === '.' ? 'Punto decimal' : k, onclick: () => press(k) },
          k === 'back' ? icon('backspace', 24) : k))),
    error: h('p', { id: 'entry-error', class: 'error', role: 'alert' }),
    save: h('button', { id: 'entry-save', type: 'button', class: 'primary', onclick: save }, 'Guardar'),
  };
  ui.photo.append(icon('camera', 22), ui.photoLabel);
  sheet.replaceChildren(
    h('div', { class: 'sheet-backdrop', onclick: closeEntry }),
    h('div', { class: 'sheet-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Nuevo movimiento' },
      h('header', {},
        h('h2', {}, 'Nuevo movimiento'),
        h('button', { id: 'entry-close', type: 'button', class: 'icon-btn', 'aria-label': 'Cerrar', onclick: closeEntry }, icon('x', 20))),
      h('div', { class: 'sheet-pair' }, ui.wallets, ui.types),
      h('label', { class: 'amount-field' }, h('span', {}, 'Q'), ui.amount),
      ui.cats,
      ui.keypad,
      h('div', { class: 'details' }, ui.date, ui.desc, ui.photo),
      ui.error,
      ui.save),
  );
  document.getElementById('fab').addEventListener('click', () => openEntry());
}

// openEntry({ type: 'income' }) abre directo en ingreso (atajos de Inicio).
export function openEntry({ type = 'expense' } = {}) {
  state = { wallet: savedWallet(), type, categoryId: null, photo: null };
  ui.amount.value = '';
  ui.desc.value = '';
  ui.date.value = localDate();
  ui.error.textContent = '';
  setPhotoLabel(false);
  ui.save.disabled = false;
  paint();
  sheet.hidden = false;
  document.body.classList.add('sheet-open');
  ui.amount.focus({ preventScroll: true });
}

export function closeEntry() {
  sheet.hidden = true;
  document.body.classList.remove('sheet-open');
}

// Teclado en pantalla: dígitos, un solo punto y máximo 2 decimales.
function press(k) {
  let v = ui.amount.value;
  if (k === 'back') v = v.slice(0, -1);
  else if (k === '.') {
    if (!v.includes('.')) v = (v || '0') + '.';
  } else if (v.includes('.') ? v.split('.')[1].length < 2 : v.length < 9) {
    v = v === '0' ? k : v + k;
  }
  ui.amount.value = v;
  ui.error.textContent = '';
}

function setPhotoLabel(ready) {
  ui.photo.setAttribute('aria-pressed', String(ready));
  ui.photoLabel.textContent = ready ? 'Foto lista (toca para quitar)' : 'Foto';
}

function setWallet(name) {
  state.wallet = name;
  state.categoryId = null;
  localStorage.setItem(WALLET_KEY, name);
  paint();
}

function setType(type) {
  state.type = type;
  state.categoryId = null;
  paint();
}

function paint() {
  for (const b of ui.wallets.children) b.setAttribute('aria-pressed', String(b.dataset.wallet === state.wallet));
  for (const b of ui.types.children) b.setAttribute('aria-pressed', String(b.dataset.type === state.type));
  renderCategories();
}

async function renderCategories() {
  const mine = ++renderToken; // si el usuario cambia de billetera rápido, gana la última
  ui.cats.replaceChildren(); // sin botones viejos: tocar uno elegiría una categoría de otra billetera
  const list = await getCategoriesByType(WALLET_IDS[state.wallet], state.type);
  if (mine !== renderToken) return;
  ui.cats.replaceChildren(
    ...list.map((c) =>
      h('button', { type: 'button', class: 'cat', 'data-id': c.id, 'aria-pressed': String(state.categoryId === c.id), onclick: () => pick(c.id) },
        h('span', { class: 'cat-icon', 'aria-hidden': 'true' }, c.icon),
        h('span', {}, c.name))),
  );
}

function pick(id) {
  state.categoryId = id;
  for (const b of ui.cats.children) b.setAttribute('aria-pressed', String(b.dataset.id === id));
}

async function onPhoto() {
  if (state.photo) {
    state.photo = null;
    setPhotoLabel(false);
    return;
  }
  try {
    const file = await capturePhoto();
    if (!file) return;
    state.photo = await compressImage(file);
    setPhotoLabel(true);
  } catch (err) {
    ui.error.textContent = `No se pudo procesar la foto: ${err.message}`;
  }
}

async function save() {
  ui.error.textContent = '';
  const amount = parseAmount(ui.amount.value);
  if (amount === null || amount <= 0) return void (ui.error.textContent = 'Escribe un monto válido, por ejemplo 125.50');
  if (!state.categoryId) return void (ui.error.textContent = 'Elige una categoría');
  ui.save.disabled = true; // evita duplicados por doble toque
  try {
    const tx = await createTransaction({
      wallet_id: WALLET_IDS[state.wallet],
      category_id: state.categoryId,
      type: state.type,
      amount,
      description: ui.desc.value.trim(),
      date: ui.date.value || undefined,
      _pendingPhoto: state.photo ?? undefined,
    });
    closeEntry();
    document.dispatchEvent(new CustomEvent('transactionsaved', { detail: tx }));
  } catch (err) {
    ui.error.textContent = err.message;
    ui.save.disabled = false;
  }
}
