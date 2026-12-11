import { h } from './dom.js';
import { WALLET_IDS, getCategoriesByWallet } from './categories.js';
import { getMonthlyReport } from './reports.js';
import { getBudgets, setBudget, deleteBudget, budgetLevel } from './budgets.js';
import { getScope } from './prefs.js';
import { scopeBar } from './ui.js';
import { formatQ, MONTHS } from './format.js';
import { icon } from './icons.js';

const now = new Date();
const view = { year: now.getFullYear(), month: now.getMonth() + 1 }; // el libro lo da getScope()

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
    const r = await getMonthlyReport(y, mo, WALLET_IDS[getScope()]);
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
  const r = await getMonthlyReport(year, month, WALLET_IDS[getScope()]);
  const empty = r.totalIncome === 0 && r.totalExpense === 0;
  const history = empty ? null : await lastMonths(year, month);
  const limits = { ids: await expenseCategoryIds(), budgets: await getBudgets() };

  document.getElementById('report-content').replaceChildren(
    h('div', { class: 'month-nav' },
      h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Mes anterior', onclick: () => step(-1) }, icon('caret-left', 20)),
      h('h2', { class: 'report-title' }, `${MONTHS[month - 1]} ${year}`),
      h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Mes siguiente', onclick: () => step(1) }, icon('caret-right', 20))),
    scopeBar(),
    h('div', { class: 'cards' },
      card('income', 'Ingresos', r.totalIncome, delta(r.totalIncome, r.comparison.prevIncome, true)),
      card('expense', 'Gastos', r.totalExpense, delta(r.totalExpense, r.comparison.prevExpense, false)),
      card('balance', 'Balance', r.balance)),
    history ? trend(history) : null,
    h('div', { class: 'breakdown' },
      empty
        ? h('p', { class: 'empty' }, 'No hay movimientos este mes')
        : [bars('Gastos por categoría', 'expense', r.byCategory, limits), bars('Ingresos por categoría', 'income', r.byCategory)]),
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

// Nombres de categorías de gasto del libro activo → id (dentro de un libro el nombre es único).
async function expenseCategoryIds() {
  return new Map((await getCategoriesByWallet(WALLET_IDS[getScope()])).filter((c) => c.type === 'expense').map((c) => [c.name, c.id]));
}

function bars(title, type, byCategory, limits) {
  const rows = byCategory.filter((c) => c.type === type);
  if (!rows.length) return null;
  const sum = rows.reduce((s, c) => s + c.total, 0);
  return h('section', { class: 'bars' },
    h('h3', {}, title),
    h('ul', {}, rows.map((c, i) => (limits ? limitRow(c, sum, limits, i) : shareRow(c, sum, type, i)))));
}

function shareRow(c, sum, type, idx = 0) {
  const pct = Math.round((c.total / sum) * 1000) / 10;
  return h('li', { class: 'bar-row', style: `--i:${idx}` },
    h('div', { class: 'bar-label' }, h('span', {}, c.category), h('span', {}, `${formatQ(c.total)} · ${pct}%`)),
    h('div', { class: 'bar' }, h('span', { class: type, style: `width:${pct}%` })));
}

function limitRow(c, sum, { ids, budgets }, idx = 0) {
  const id = ids.get(c.category);
  const limit = budgets.get(id);
  const pct = Math.round((c.total / (limit ?? sum)) * 1000) / 10;
  const lv = budgetLevel(c.total, limit);
  const level = lv === 'over' ? 'over' : lv === 'warn' ? 'warn' : 'expense';
  const form = limitForm(id, limit);
  return h('li', { class: 'bar-row', style: `--i:${idx}` },
    h('div', { class: 'bar-label' },
      h('span', {}, c.category),
      h('span', {}, limit === undefined ? `${formatQ(c.total)} · ${pct}%` : `${formatQ(c.total)} de ${formatQ(limit)} · ${pct}%`)),
    h('div', { class: 'bar' }, h('span', { class: level, style: `width:${Math.min(pct, 100)}%` })),
    lv === 'over' || lv === 'warn'
      ? h('small', { class: `budget-alert ${level}` }, pct >= 100 ? 'Superaste el presupuesto' : `Llevas el ${pct}% del presupuesto`)
      : null,
    h('button', { type: 'button', class: 'link', onclick: () => (form.hidden = !form.hidden) }, limit === undefined ? 'Fijar límite' : 'Editar límite'),
    form);
}

function limitForm(id, limit) {
  const input = h('input', { type: 'number', inputmode: 'decimal', min: '0.01', step: '0.01', placeholder: 'Límite mensual', 'aria-label': 'Límite mensual en quetzales', value: limit ?? '' });
  const err = h('small', { class: 'error', role: 'status' });
  return h('form', {
    class: 'budget-form', hidden: true,
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        await setBudget(id, input.value);
        await draw();
      } catch {
        err.textContent = 'Escribe un monto mayor que 0.';
      }
    },
  },
  input,
  h('button', { type: 'submit', class: 'ghost' }, 'Guardar'),
  limit === undefined ? null : h('button', { type: 'button', class: 'ghost', onclick: async () => { await deleteBudget(id); await draw(); } }, 'Quitar'),
  err);
}
