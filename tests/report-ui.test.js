import { renderReport } from '../js/report-ui.js';
import { loadIndex } from './dom.js';
import { seedCategories, SEED_CATEGORIES, WALLET_IDS } from '../js/categories.js';
import { createTransaction } from '../js/transactions.js';

const $ = (s) => document.querySelector(s);
const text = (s) => $(s)?.textContent ?? '';
const add = (over) =>
  createTransaction({
    wallet_id: WALLET_IDS.Personal,
    category_id: SEED_CATEGORIES[23].id, // Comida
    type: 'expense',
    amount: 10,
    date: '2026-12-10',
    ...over,
  });
const SHOWS = SEED_CATEGORIES[13].id;

beforeEach(async () => {
  localStorage.clear();
  loadIndex();
  await seedCategories();
});

describe('renderReport', () => {
  it('muestra el mes, ingresos, gastos y balance', async () => {
    await add({ type: 'income', category_id: SHOWS, amount: 500.5 });
    await add({ amount: 120.25 });
    await renderReport(2026, 12);
    expect(text('.report-title')).toBe('Diciembre 2026');
    expect(text('.card.income strong')).toBe('Q500.50');
    expect(text('.card.expense strong')).toBe('Q120.25');
    expect(text('.card.balance strong')).toBe('Q380.25');
  });

  it('dibuja barras proporcionales por categoría de gasto', async () => {
    await add({ category_id: SEED_CATEGORIES[24].id, amount: 75 }); // Transporte
    await add({ amount: 25 }); // Comida
    await renderReport(2026, 12);
    const bars = [...document.querySelectorAll('#report-content .bar-row')];
    expect(bars).toHaveLength(2);
    expect(bars[0].textContent).toContain('Transporte');
    expect(bars[0].textContent).toContain('Q75.00');
    expect(bars[0].querySelector('.bar > span').style.width).toBe('75%');
    expect(bars[1].querySelector('.bar > span').style.width).toBe('25%');
  });

  it('compara con el mes anterior: ingresos que suben son verdes, gastos que suben son rojos', async () => {
    await add({ date: '2026-11-10', type: 'income', category_id: SHOWS, amount: 100 });
    await add({ date: '2026-12-10', type: 'income', category_id: SHOWS, amount: 150 });
    await add({ date: '2026-11-10', amount: 100 });
    await add({ date: '2026-12-10', amount: 50 });
    await renderReport(2026, 12);
    expect(text('.card.income .delta')).toContain('▲ 50%');
    expect($('.card.income .delta').classList.contains('good')).toBe(true);
    expect(text('.card.expense .delta')).toContain('▼ 50%');
    expect($('.card.expense .delta').classList.contains('good')).toBe(true);
  });

  it('gasto que sube es rojo; mes previo en cero se llama "nuevo"', async () => {
    await add({ date: '2026-11-10', amount: 100 });
    await add({ date: '2026-12-10', amount: 300 });
    await add({ date: '2026-12-10', type: 'income', category_id: SHOWS, amount: 80 });
    await renderReport(2026, 12);
    expect(text('.card.expense .delta')).toContain('▲ 200%');
    expect($('.card.expense .delta').classList.contains('bad')).toBe(true);
    expect(text('.card.income .delta')).toContain('nuevo');
  });

  it('las flechas navegan entre meses, incluso de enero a diciembre', async () => {
    await renderReport(2026, 1);
    $('[data-step="-1"]').click();
    await vi.waitFor(() => expect(text('.report-title')).toBe('Diciembre 2025'));
    $('[data-step="1"]').click();
    await vi.waitFor(() => expect(text('.report-title')).toBe('Enero 2026'));
  });

  it('el selector Personal | Academia cambia de libro', async () => {
    await add({ amount: 10 });
    await add({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[7].id, amount: 90 });
    await renderReport(2026, 12);
    expect(text('.card.expense strong')).toBe('Q10.00');
    $('#report-content [data-scope="Academia"]').click(); // app.js repinta al oír scopechange
    await renderReport(2026, 12);
    expect(text('.card.expense strong')).toBe('Q90.00');
    expect($('#report-content [data-scope="Academia"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('mes sin movimientos: estado vacío', async () => {
    await renderReport(2026, 12);
    expect($('#report-content').textContent).toContain('No hay movimientos');
    expect(document.querySelectorAll('.bar-row')).toHaveLength(0);
  });
});

describe('tendencia de 6 meses', () => {
  it('dibuja 6 columnas que terminan en el mes visto, con alturas proporcionales', async () => {
    await add({ date: '2026-12-10', amount: 100 });
    await add({ date: '2026-09-10', amount: 50 });
    await renderReport(2026, 12);
    const cols = [...document.querySelectorAll('.trend-col')];
    expect(cols.map((c) => c.querySelector('small').textContent)).toEqual(['Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']);
    const expense = (i) => cols[i].querySelector('i.expense').style.height;
    expect(expense(5)).toBe('100%');
    expect(expense(2)).toBe('50%');
    expect(expense(0)).toBe('2.5%'); // sin datos: una barra mínima, no desaparece
  });

  it('cruza el cambio de año sin saltarse meses', async () => {
    await add({ date: '2026-02-10', amount: 10 });
    await renderReport(2026, 2);
    const labels = [...document.querySelectorAll('.trend-col small')].map((s) => s.textContent);
    expect(labels).toEqual(['Sep', 'Oct', 'Nov', 'Dic', 'Ene', 'Feb']);
  });

  it('sin movimientos no hay gráfica, solo el aviso', async () => {
    await renderReport(2026, 12);
    expect(document.querySelector('.trend')).toBeNull();
    expect(text('#report-content')).toContain('No hay movimientos este mes');
  });
});
