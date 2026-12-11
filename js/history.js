import { h } from './dom.js';
import { WALLET_IDS, getCategoriesByWallet } from './categories.js';
import { dbGetAll } from './db.js';
import { getTransactions } from './transactions.js';
import { getReceiptUrl } from './photos.js';
import { formatQ, localDate } from './format.js';
import { icon } from './icons.js';
import { getScope } from './prefs.js';
import { scopeBar } from './ui.js';

const defaults = () => ({ month: localDate().slice(0, 7), category: '' });
let state = defaults();

// filters: reemplaza los filtros (lo que falte vuelve a su valor por defecto; month '' = todos).
// Siempre se ve un solo libro: el activo (Personal o Academia). Sin argumento repinta con los filtros actuales.
export async function renderHistory(filters) {
  if (filters) state = { ...defaults(), ...filters };
  const scope = getScope();
  const wallet = WALLET_IDS[scope];
  const shown = await getCategoriesByWallet(wallet);
  if (!shown.some((c) => c.id === state.category)) state.category = '';
  const txs = await getTransactions({
    wallet_id: wallet,
    category_id: state.category || undefined,
    from: state.month ? `${state.month}-01` : undefined,
    to: state.month ? `${state.month}-31` : undefined,
  });

  const byId = new Map((await dbGetAll('categories')).map((c) => [c.id, c]));
  const again = () => renderHistory({ month: month.value, category: catSel.value });

  const month = h('input', { type: 'month', name: 'month', value: state.month, 'aria-label': 'Mes', onchange: again });
  const catSel = h('select', { name: 'category', 'aria-label': 'Categoría', onchange: again },
    h('option', { value: '' }, 'Categorías'),
    shown.map((c) => h('option', { value: c.id, selected: c.id === state.category }, `${c.icon} ${c.name}`)));
  document.getElementById('history-filters').replaceChildren(scopeBar(), month, catSel);

  document.getElementById('history-list').replaceChildren(
    ...(txs.length
      ? txs.map((t, i) => row(t, byId.get(t.category_id), scope, i))
      : [h('li', { class: 'empty' }, 'No hay registros')]),
  );
}

// Una fila de movimiento; también la usa Inicio para los recientes.
export function row(t, cat, wallet, i = 0) {
  return h('li', { class: 'tx', style: `--i:${i}` },
    h('span', { class: 'avatar', 'aria-hidden': 'true' }, cat?.icon ?? '•',
      h('span', { class: 'dot', 'data-wallet': wallet ?? '', title: wallet ?? '' })),
    h('div', { class: 'tx-main' },
      h('span', { class: 'tx-cat' }, cat ? cat.name : 'Sin categoría'),
      t.description ? h('span', { class: 'desc' }, t.description) : null),
    h('div', { class: 'tx-side' },
      h('span', { class: `amount ${t.type}` }, `${t.type === 'income' ? '+' : '-'}${formatQ(t.amount)}`),
      h('span', { class: 'date' }, t.date)),
    t.receipt_url
      ? h('button', { type: 'button', class: 'receipt', title: 'Ver recibo', 'aria-label': 'Ver recibo', onclick: (e) => openReceipt(e.currentTarget, t.receipt_url) }, icon('paperclip', 20))
      : null);
}

// La ventana se abre en el toque (Safari bloquea window.open tras un await) y luego se le pone la URL.
async function openReceipt(btn, path) {
  const win = window.open('', '_blank');
  try {
    const url = await getReceiptUrl(path);
    if (win) win.location.href = url;
    else location.href = url;
  } catch (err) {
    win?.close();
    btn.replaceChildren(icon('warning', 20));
    btn.title = `No se pudo abrir el recibo: ${err.message}`;
  }
}
