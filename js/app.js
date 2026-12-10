import { h } from './dom.js';
import { WALLETS, seedCategories } from './categories.js';
import { getMonthlyReport } from './reports.js';
import { formatQ, MONTHS } from './format.js';
import { initEntry } from './entry.js';
import { renderHistory } from './history.js';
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
  const cards = await Promise.all(
    WALLETS.map(async (w) => {
      const r = await getMonthlyReport(now.getFullYear(), now.getMonth() + 1, w.id);
      return h('article', { class: 'wallet-card', 'data-wallet': w.name },
        h('h2', {}, `${w.icon} ${w.name}`),
        h('dl', {},
          line('income', 'Ingresos', r.totalIncome),
          line('expense', 'Gastos', r.totalExpense),
          line('balance', 'Balance', r.balance)));
    }),
  );
  document.getElementById('home-cards').replaceChildren(
    h('p', { class: 'month-label' }, `${MONTHS[now.getMonth()]} ${now.getFullYear()}`),
    ...cards,
  );
}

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
