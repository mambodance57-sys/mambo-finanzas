import { h } from './dom.js';
import { WALLET_IDS, getCategoriesByWallet, seedCategories } from './categories.js';
import { getMonthlyReport } from './reports.js';
import { formatQ, MONTHS } from './format.js';
import { initEntry } from './entry.js';
import { renderHistory, row } from './history.js';
import { dbGetAll } from './db.js';
import { getTransactions } from './transactions.js';
import { getBudgets, setBudget, budgetAlertFor } from './budgets.js';
import { renderChart } from './chart.js';
import { paintIcons } from './icons.js';
import { applyTheme, getScope } from './prefs.js';
import { scopeBar, toast } from './ui.js';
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
  document.getElementById('pill')?.style.setProperty('--tab', SCREENS.indexOf(screen));
  document.dispatchEvent(new CustomEvent('screenchange', { detail: { screen } }));
}

export function wireNav() {
  for (const b of document.querySelectorAll('[data-nav]')) b.addEventListener('click', () => navigate(b.dataset.nav));
  wireLens();
  // El brillo del vidrio sigue al dedo o al cursor (solo en los elementos de vidrio).
  document.addEventListener('pointermove', (e) => {
    const g = e.target.closest?.('.lg');
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty('--mx', `${e.clientX - r.left}px`);
    g.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
}

// La lente de vidrio se puede arrastrar entre pestañas; un toque normal lo atiende el botón.
function wireLens() {
  const pill = document.getElementById('pill');
  const lens = document.getElementById('lens');
  if (!pill || !lens || pill.dataset.wired) return;
  pill.dataset.wired = '1';
  let drag = null;
  let swallow = false;
  const slot = () => (pill.getBoundingClientRect().width - 10) / SCREENS.length;
  const indexAt = (x) => Math.min(SCREENS.length - 1, Math.max(0, Math.floor((x - pill.getBoundingClientRect().left - 5) / slot())));
  pill.addEventListener('pointerdown', (e) => (drag = { x0: e.clientX, moved: false }));
  pill.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.x0) < 8) return;
      drag.moved = true;
      lens.classList.add('drag');
      try { pill.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    }
    const left = e.clientX - pill.getBoundingClientRect().left - 5 - slot() / 2;
    lens.style.transform = `translateX(${Math.min(slot() * (SCREENS.length - 1), Math.max(0, left))}px)`;
    for (const b of pill.querySelectorAll('[data-nav]')) b.classList.toggle('active', b.dataset.nav === SCREENS[indexAt(e.clientX)]);
  });
  const end = (e) => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) return;
    swallow = true;
    lens.classList.remove('drag');
    lens.style.transform = '';
    navigate(SCREENS[indexAt(e.clientX)]);
  };
  pill.addEventListener('pointerup', end);
  pill.addEventListener('pointercancel', end);
  pill.addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.stopPropagation();
  }, true);
}

// Cifra grande con la Q pequeña delante, como en el prototipo.
function bigQ(n) {
  const [sign, rest] = formatQ(n).startsWith('-') ? ['-', formatQ(n).slice(2)] : ['', formatQ(n).slice(1)];
  return h('span', {}, sign, h('small', { class: 'q' }, 'Q'), rest);
}

let homeSel = null; // categoría de gasto elegida en el gráfico (filtra los recientes)

export async function renderHome() {
  const scope = getScope();
  const wallet = WALLET_IDS[scope];
  const now = new Date();
  const [r, visible, allCats, budgets, txs] = await Promise.all([
    getMonthlyReport(now.getFullYear(), now.getMonth() + 1, wallet),
    getCategoriesByWallet(wallet),
    dbGetAll('categories'),
    getBudgets(),
    getTransactions({ wallet_id: wallet }),
  ]);
  const byId = new Map(allCats.map((c) => [c.id, c]));
  const spentOf = new Map(r.byCategory.filter((c) => c.type === 'expense').map((c) => [c.category, c.total]));
  const expenseCats = visible.filter((c) => c.type === 'expense');
  const cols = expenseCats
    .map((c) => ({ id: c.id, name: c.name, icon: c.icon, spent: spentOf.get(c.name) ?? 0, limit: budgets.get(c.id) }))
    .filter((c) => c.spent || c.limit)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 6);
  if (!cols.some((c) => c.id === homeSel)) homeSel = null;
  // "Quedan": solo cuenta las categorías que tienen límite
  const limits = expenseCats.filter((c) => budgets.has(c.id));
  const left = limits.reduce((s, c) => s + budgets.get(c.id) - (spentOf.get(c.name) ?? 0), 0);

  const recent = h('ul', { class: 'tx-list', id: 'home-recent' });
  const paintRecent = () => {
    const list = txs.filter((t) => !homeSel || t.category_id === homeSel).slice(0, homeSel ? 20 : 5);
    recent.replaceChildren(...(list.length
      ? list.map((t, i) => row(t, byId.get(t.category_id), scope, i))
      : [h('li', { class: 'empty' }, homeSel ? 'Sin movimientos en esta categoría' : 'Aún no hay movimientos. Toca + para registrar el primero.')]));
  };
  const chip = h('button', { type: 'button', class: 'chip', hidden: true, onclick: () => chart.querySelector(`.col[data-id="${homeSel}"]`)?.click() });
  const chart = renderChart(cols, {
    selected: homeSel,
    onSelect: (id) => {
      homeSel = id;
      const c = cols.find((x) => x.id === id);
      chip.hidden = !c;
      chip.textContent = c ? `${c.icon} ${c.name}  ✕` : '';
      paintRecent();
    },
    onLimit: async (id, value) => {
      await setBudget(id, value);
      toast(`Límite de ${cols.find((x) => x.id === id).name}: ${formatQ(value)}`);
      renderHome();
    },
  });
  paintRecent();
  const sel0 = cols.find((c) => c.id === homeSel);
  if (sel0) {
    chip.hidden = false;
    chip.textContent = `${sel0.icon} ${sel0.name}  ✕`;
  }

  document.getElementById('home-cards').replaceChildren(
    scopeBar(),
    h('p', { class: 'month-label' }, `${MONTHS[now.getMonth()]} ${now.getFullYear()} · ${scope}`),
    h('section', { class: 'hero', 'aria-label': 'Resumen del mes' },
      h('span', { class: 'hero-label' }, 'Gastado este mes'),
      h('strong', { class: 'hero-amount' }, bigQ(r.totalExpense)),
      h('div', { class: 'hero-stats' },
        h('span', { class: 'pill ink' }, limits.length ? (left >= 0 ? `Quedan ${formatQ(left)}` : `Excedido ${formatQ(-left)}`) : 'Sin límites'),
        h('span', { class: 'pill soft' }, 'Ingresos ', h('b', {}, `+${formatQ(r.totalIncome)}`)),
        h('span', { class: `pill soft${r.balance < 0 ? ' neg' : ''}` }, 'Balance ', h('b', {}, formatQ(r.balance))))),
    chart,
    h('div', { class: 'legend' }, h('span', { class: 'k-ok' }, 'Bajo'), h('span', { class: 'k-warn' }, 'Alerta'), h('span', { class: 'k-over' }, 'Superado')),
    h('div', { class: 'section-head' },
      h('h2', {}, 'Movimientos'),
      h('span', { class: 'hint' }, cols.length ? 'toca · mantén y arrastra para el límite' : ''),
      h('button', { type: 'button', class: 'link', onclick: () => navigate('history') }, 'Ver todo')),
    chip,
    recent,
  );
}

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
  applyTheme();
  paintIcons();
  wireNav();
  initEntry();
  if (!listening) {
    listening = true; // los eventos de document se registran una sola vez
    document.addEventListener('screenchange', () => refresh());
    document.addEventListener('scopechange', () => {
      homeSel = null;
      refresh();
    });
    document.addEventListener('transactionsaved', async (e) => {
      refresh();
      syncAll();
      try {
        const alert = await budgetAlertFor(e.detail);
        if (alert) toast(alert.text, alert.level === 'over' ? 'over' : 'warn');
      } catch (err) {
        console.warn('Aviso de presupuesto:', err);
      }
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
