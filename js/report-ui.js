import { h } from './dom.js';
import { WALLETS, WALLET_IDS } from './categories.js';
import { getMonthlyReport } from './reports.js';
import { formatQ, MONTHS } from './format.js';

const now = new Date();
const view = { year: now.getFullYear(), month: now.getMonth() + 1, wallet: '' }; // wallet: '' | 'Personal' | 'Academia'

// Sin argumentos repinta el mes que se estaba viendo.
export function renderReport(year = view.year, month = view.month) {
  Object.assign(view, { year, month });
  return draw();
}

function step(delta) {
  const m = view.month - 1 + delta;
  view.year += Math.floor(m / 12);
  view.month = ((m % 12) + 12) % 12 + 1;
  return draw();
}

async function draw() {
  const { year, month } = view;
  const r = await getMonthlyReport(year, month, WALLET_IDS[view.wallet]);
  const empty = r.totalIncome === 0 && r.totalExpense === 0;

  document.getElementById('report-content').replaceChildren(
    h('div', { class: 'month-nav' },
      h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Mes anterior', onclick: () => step(-1) }, '←'),
      h('h2', { class: 'report-title' }, `${MONTHS[month - 1]} ${year}`),
      h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Mes siguiente', onclick: () => step(1) }, '→')),
    h('div', { class: 'seg' },
      [['', 'Todas'], ...WALLETS.map((w) => [w.name, w.name])].map(([name, label]) =>
        h('button', { type: 'button', 'data-wallet': name, 'aria-pressed': String(view.wallet === name), onclick: () => ((view.wallet = name), draw()) }, label))),
    h('div', { class: 'cards' },
      card('income', 'Ingresos', r.totalIncome, delta(r.totalIncome, r.comparison.prevIncome, true)),
      card('expense', 'Gastos', r.totalExpense, delta(r.totalExpense, r.comparison.prevExpense, false)),
      card('balance', 'Balance', r.balance)),
    h('div', { class: 'breakdown' },
      empty
        ? h('p', { class: 'empty' }, 'No hay movimientos este mes')
        : [bars('Gastos por categoría', 'expense', r.byCategory), bars('Ingresos por categoría', 'income', r.byCategory)]),
  );
}

function card(kind, label, amount, d) {
  return h('div', { class: `card ${kind}` },
    h('span', { class: 'label' }, label),
    h('strong', {}, formatQ(amount)),
    d ? h('small', { class: `delta ${d.cls}` }, d.text) : null);
}

// Subir ingresos es bueno (verde); subir gastos es malo (rojo).
function delta(cur, prev, upIsGood) {
  if (prev === 0) return cur > 0 ? { text: 'nuevo', cls: 'neutral' } : null;
  if (cur === prev) return { text: '= igual que el mes anterior', cls: 'neutral' };
  const up = cur > prev;
  const pct = Math.round((Math.abs(cur - prev) / prev) * 100);
  return { text: `${up ? '▲' : '▼'} ${pct}% vs mes anterior`, cls: up === upIsGood ? 'good' : 'bad' };
}

function bars(title, type, byCategory) {
  const rows = byCategory.filter((c) => c.type === type);
  if (!rows.length) return null;
  const sum = rows.reduce((s, c) => s + c.total, 0);
  return h('section', { class: 'bars' },
    h('h3', {}, title),
    h('ul', {}, rows.map((c) => {
      const pct = Math.round((c.total / sum) * 1000) / 10;
      return h('li', { class: 'bar-row' },
        h('div', { class: 'bar-label' }, h('span', {}, c.category), h('span', {}, `${formatQ(c.total)} · ${pct}%`)),
        h('div', { class: 'bar' }, h('span', { class: type, style: `width:${pct}%` })));
    })));
}
