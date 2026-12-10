import { h } from './dom.js';
import { WALLETS, seedCategories } from './categories.js';
import { getMonthlyReport } from './reports.js';
import { formatQ, MONTHS } from './format.js';
import { initEntry, openEntry } from './entry.js';
import { renderHistory, row } from './history.js';
import { dbGetAll } from './db.js';
import { getTransactions } from './transactions.js';
import { icon, paintIcons } from './icons.js';
import { renderReport } from './report-ui.js';
import { renderSettings } from './settings.js';
import { getUser } from './supabase.js';
import { isOnline, syncToServer, syncFromServer, startAutoSync } from './sync.js';

const SCREENS = ['home', 'history', 'report', 'settings'];
const views = {
  home: () => renderHome(),
  history: () => renderHistory(),
  report: () => renderReport(),
  settings: () => renderSettings(),
};
let current = 'home';

export function navigate(screen) {
  if (!SCREENS.includes(screen)) return;
  current = screen;
  for (const s of SCREENS) {
    const section = document.getElementById(`screen-${s}`);
    section.classList.toggle('active', s === screen);
    section.hidden = s !== screen;
  }
  for (const b of document.querySelectorAll('[data-nav]')) {
    const on = b.dataset.nav === screen;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  document.dispatchEvent(new CustomEvent('screenchange', { detail: { screen } }));
}

export function wireNav() {
  for (const b of document.querySelectorAll('[data-nav]')) b.addEventListener('click', () => navigate(b.dataset.nav));
}

export async function renderHome() {
  const now = new Date();
  const [reports, cats, txs] = await Promise.all([
    Promise.all(WALLETS.map((w) => getMonthlyReport(now.getFullYear(), now.getMonth() + 1, w.id))),
    dbGetAll('categories'),
    getTransactions({}),
  ]);
  const sum = (k) => reports.reduce((s, r) => s + Math.round(r[k] * 100), 0) / 100; // en centavos: sin errores de coma flotante
  const byId = new Map(cats.map((c) => [c.id, c]));
  const walletName = new Map(WALLETS.map((w) => [w.id, w.name]));

  document.getElementById('home-cards').replaceChildren(
    h('p', { class: 'month-label' }, `${MONTHS[now.getMonth()]} ${now.getFullYear()}`),
    h('section', { class: 'hero', 'aria-label': 'Balance del mes' },
      h('span', { class: 'hero-label' }, 'Balance del mes'),
      h('strong', { class: 'hero-amount' }, formatQ(sum('balance'))),
      h('div', { class: 'hero-stats' },
        stat('arrow-down', 'Ingresos', sum('totalIncome')),
        stat('arrow-up', 'Gastos', sum('totalExpense')))),
    h('div', { class: 'actions' },
      action('arrow-up', 'Gasto', () => openEntry({ type: 'expense' })),
      action('arrow-down', 'Ingreso', () => openEntry({ type: 'income' })),
      action('chart-bar', 'Reporte', () => navigate('report'))),
    h('div', { class: 'wallets' },
      WALLETS.map((w, i) =>
        h('article', { class: 'wallet-card', 'data-wallet': w.name },
          h('h2', {}, w.name),
          h('dl', {},
            line('income', 'Ingresos', reports[i].totalIncome),
            line('expense', 'Gastos', reports[i].totalExpense),
            line('balance', 'Balance', reports[i].balance))))),
    h('div', { class: 'section-head' },
      h('h2', {}, 'Movimientos recientes'),
      h('button', { type: 'button', class: 'link', onclick: () => navigate('history') }, 'Ver todo')),
    h('ul', { class: 'tx-list', id: 'home-recent' },
      txs.length
        ? txs.slice(0, 5).map((t) => row(t, byId.get(t.category_id), walletName.get(t.wallet_id)))
        : [h('li', { class: 'empty' }, 'Aún no hay movimientos. Toca + para registrar el primero.')]),
  );
}

const stat = (ico, label, amount) =>
  h('div', { class: 'hero-stat' }, icon(ico, 28), h('span', {}, label, h('b', {}, formatQ(amount))));

const action = (ico, label, onclick) =>
  h('button', { type: 'button', class: 'action', onclick }, h('span', { class: 'circle' }, icon(ico, 24)), h('span', {}, label));

const line = (cls, label, amount) =>
  h('div', { class: `${cls} ${cls === 'balance' ? (amount < 0 ? 'negative' : 'positive') : ''}`.trim() },
    h('dt', {}, label),
    h('dd', {}, formatQ(amount)));

// Sube lo pendiente y baja lo nuevo. Los fallos se registran, nunca rompen la app.
async function syncAll() {
  if (!isOnline()) return;
  try {
    if (!(await getUser())) return;
    await syncToServer();
    await syncFromServer();
    document.dispatchEvent(new CustomEvent('datasynced'));
  } catch (err) {
    console.warn('Sincronización fallida:', err);
  }
}

const refresh = () => Promise.resolve(views[current]()).catch(console.error);

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'SYNC') syncAll();
  });
  const reg = await navigator.serviceWorker.register('sw.js');
  // Si no hay internet al guardar, el navegador intenta sincronizar cuando vuelva (no existe en iOS: ahí sirve el evento "online").
  document.addEventListener('transactionsaved', () => reg.sync?.register('sync-transactions').catch(() => {}));
}

let listening = false;

export async function initApp() {
  paintIcons();
  wireNav();
  initEntry();
  if (!listening) {
    listening = true; // los eventos de document se registran una sola vez
    document.addEventListener('screenchange', () => refresh());
    document.addEventListener('transactionsaved', () => {
      refresh();
      syncAll();
    });
    document.addEventListener('datasynced', () => current !== 'settings' && refresh());
  }

  await seedCategories();
  navigate('home');
  startAutoSync();
  await registerServiceWorker().catch((err) => console.warn('Service worker:', err));

  let user = null;
  try {
    user = await getUser();
  } catch (err) {
    console.warn('No se pudo leer la sesión:', err);
  }
  if (!user) return navigate('settings');
  await syncAll();
}
