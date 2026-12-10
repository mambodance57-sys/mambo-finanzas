import { h } from './dom.js';
import { WALLETS, WALLET_IDS } from './categories.js';
import { getMonthlyReport } from './reports.js';
import { formatQ, MONTHS } from './format.js';
import { icon } from './icons.js';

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

// Ingresos y gastos de los 6 meses que terminan en el mes visto.
async function lastMonths(year, month) {
  const out = [];
  for (let i = 5; i >= 0; i--) {
    const m = month - 1 - i;
    const y = year + Math.floor(m / 12);
    const mo = ((m % 12) + 12) % 12 + 1;
    const r = await getMonthlyReport(y, mo, WALLET_IDS[view.wallet]);
    out.push({ label: MONTHS[mo - 1].slice(0, 3), income: r.totalIncome, expense: r.totalExpense });
  }
  return out;
}

function trend(data) {
  const max = Math.max(...data.flatMap((d) => [d.income, d.expense]), 1);
  const bar = (kind, v) => h('i', { class: kind, style: `height:${Math.max((v / max) * 100, 2.5)}%`, title: `${kind === 'income' ? 'Ingresos' : 'Gastos'}: ${formatQ(v)}` });
  return h('section', { class: 'trend', 'aria-label': 'Ingresos y gastos de los últimos 6 meses' },
    h('h3', {}, 'Últimos 6 meses'),
    h('div', { class: 'trend-cols' },
      data.map((d, i) =>
        h('div', { class: `trend-col${i === data.length - 1 ? ' now' : ''}` },
          h('div', { class: 'trend-bars' }, bar('income', d.income), bar('expense', d.expense)),
          h('small', {}, d.label)))),
    h('div', { class: 'trend-key' }, h('span', { class: 'income' }, 'Ingresos'), h('span', { class: 'expense' }, 'Gastos')));
}

async function draw() {
  const { year, month } = view;
  const r = await getMonthlyReport(year, month, WALLET_IDS[view.wallet]);
  const empty = r.totalIncome === 0 && r.totalExpense === 0;
  const history = empty ? null : await lastMonths(year, month);

  document.getElementById('report-content').replaceChildren(
    h('div', { class: 'month-nav' },
      h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Mes anterior', onclick: () => step(-1) }, icon('caret-left', 20)),
      h('h2', { class: 'report-title' }, `${MONTHS[month - 1]} ${year}`),
      h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Mes siguiente', onclick: () => step(1) }, icon('caret-right', 20))),
    h('div', { class: 'seg report-wallets' },
      [['', 'Todas'], ...WALLETS.map((w) => [w.name, w.name])].map(([name, label]) =>
        h('button', { type: 'button', 'data-wallet': name, 'aria-pressed': String(view.wallet === name), onclick: () => ((view.wallet = name), draw()) }, label))),
    h('div', { class: 'cards' },
      card('income', 'Ingresos', r.totalIncome, delta(r.totalIncome, r.comparison.prevIncome, true)),
      card('expense', 'Gastos', r.totalExpense, delta(r.totalExpense, r.comparison.prevExpense, false)),
      card('balance', 'Balance', r.balance)),
    history ? trend(history) : null,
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
