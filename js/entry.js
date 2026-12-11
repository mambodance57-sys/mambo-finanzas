import { h } from './dom.js';
import { WALLETS, WALLET_IDS, getCategoriesByType } from './categories.js';
import { createTransaction } from './transactions.js';
import { capturePhoto, compressImage } from './photos.js';
import { formatQ, localDate } from './format.js';
import { getScope, setScope } from './prefs.js';
import { categoryForm } from './category-form.js';
import { icon } from './icons.js';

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

const savedWallet = getScope; // la hoja guarda en el libro activo (Personal o Academia)

// "100+50" → 150. Cada sumando se lee como un monto normal; null si alguno es inválido.
export function sumAmount(raw) {
  const parts = String(raw ?? '').split('+').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const nums = parts.map(parseAmount);
  return nums.includes(null) ? null : Math.round(nums.reduce((a, n) => a + Math.round(n * 100), 0)) / 100;
}

export function initEntry() {
  sheet = document.getElementById('entry-sheet');
  state = { wallet: savedWallet(), type: 'expense', categoryId: null, photo: null };
  ui = {
    wallets: h('div', { class: 'seg', id: 'entry-wallets' }, WALLETS.map((w) =>
      h('button', { type: 'button', 'data-wallet': w.name, onclick: () => setWallet(w.name) }, w.name))),
    types: h('div', { class: 'seg', id: 'entry-types' }, [['expense', 'Gasto'], ['income', 'Ingreso']].map(([t, label]) =>
      h('button', { type: 'button', 'data-type': t, onclick: () => setType(t) }, label))),
    // inputmode none: el teclado del iPhone no se abre; se usa el teclado de abajo (el físico sigue funcionando)
    amount: h('input', { id: 'entry-amount', inputmode: 'none', placeholder: '0', autocomplete: 'off', 'aria-label': 'Monto en quetzales', oninput: paintSum }),
    cats: h('div', { id: 'entry-cats', class: 'cat-grid' }),
    sum: h('p', { id: 'entry-sum', class: 'sum', 'aria-live': 'polite' }),
    newcat: h('button', { id: 'entry-newcat', type: 'button', class: 'link', 'aria-expanded': 'false', onclick: toggleNewCat }, '＋ Nueva categoría'),
    newcatForm: categoryForm({
      walletId: () => WALLET_IDS[state.wallet],
      type: () => state.type,
      onAdded: async (cat) => {
        state.categoryId = cat.id;
        ui.newcatForm.hidden = true;
        ui.newcat.setAttribute('aria-expanded', 'false');
        await renderCategories();
        ui.cats.querySelector(`[data-id="${cat.id}"]`)?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
      },
    }),
    desc: h('input', { id: 'entry-desc', placeholder: 'Nota', 'aria-label': 'Nota (opcional)', maxlength: 120, autocomplete: 'off' }),
    date: h('input', { id: 'entry-date', type: 'date', 'aria-label': 'Fecha' }),
    photoLabel: h('span', { class: 'sr-only' }, 'Foto'),
    photo: h('button', { id: 'entry-photo', type: 'button', class: 'ghost', 'aria-pressed': 'false', 'aria-label': 'Foto del recibo', onclick: onPhoto }),
    keypad: h('div', { class: 'keypad', role: 'group', 'aria-label': 'Teclado numérico' },
      ...['1', '2', '3', 'back', '4', '5', '6', '+', '7', '8', '9', '=', '.', '0', '00', 'C'].map((k) =>
        h('button', { type: 'button', class: `key${'+='.includes(k) ? ' op' : ''}`, 'data-key': k, 'aria-label': KEY_LABEL[k] ?? k, onclick: () => press(k) },
          k === 'back' ? icon('backspace', 24) : k))),
    error: h('p', { id: 'entry-error', class: 'error', role: 'alert' }),
    save: h('button', { id: 'entry-save', type: 'button', class: 'primary lg', onclick: save }, 'Guardar'),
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
      ui.sum,
      ui.cats,
      ui.newcat,
      ui.newcatForm,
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
  paintSum();
  ui.desc.value = '';
  ui.date.value = localDate();
  ui.newcatForm.hidden = true;
  ui.newcat.setAttribute('aria-expanded', 'false');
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

const KEY_LABEL = { back: 'Borrar', '.': 'Punto decimal', '+': 'Sumar', '=': 'Calcular total', C: 'Limpiar', '00': 'Doble cero' };

// Teclado en pantalla: dígitos, un solo punto por sumando, máximo 2 decimales y sumas con "+".
function press(k) {
  let v = ui.amount.value;
  const last = v.split('+').pop();
  if (k === 'back') v = v.slice(0, -1);
  else if (k === 'C') v = '';
  else if (k === '+') {
    if (v && !v.endsWith('+') && !v.endsWith('.')) v += '+';
  } else if (k === '=') {
    const total = sumAmount(v);
    if (total !== null) v = String(total);
  } else if (k === '.') {
    if (!last.includes('.')) v += last ? '.' : '0.';
  } else if (k === '00') {
    if (last) press('0'), press('0');
    return;
  } else if (last.includes('.') ? last.split('.')[1].length < 2 : last.length < 9) {
    v = last === '0' ? v.slice(0, -1) + k : v + k;
  }
  ui.amount.value = v;
  ui.error.textContent = '';
  paintSum();
}

// Con una suma en curso muestra el total parcial.
function paintSum() {
  const total = ui.amount.value.includes('+') ? sumAmount(ui.amount.value) : null;
  ui.sum.textContent = total === null ? '' : `= ${formatQ(total)}`;
}

function toggleNewCat() {
  ui.newcatForm.hidden = !ui.newcatForm.hidden;
  ui.newcat.setAttribute('aria-expanded', String(!ui.newcatForm.hidden));
  if (!ui.newcatForm.hidden) ui.newcatForm.querySelector('input')?.focus();
}

function setPhotoLabel(ready) {
  ui.photo.setAttribute('aria-pressed', String(ready));
  ui.photoLabel.textContent = ready ? 'Foto lista (toca para quitar)' : 'Foto';
}

function setWallet(name) {
  state.wallet = name;
  state.categoryId = null;
  setScope(name);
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
  const raw = ui.amount.value;
  const amount = raw.includes('+') ? sumAmount(raw) : parseAmount(raw);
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
