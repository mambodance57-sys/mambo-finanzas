import { renderReport } from '../js/report-ui.js';
import { loadIndex } from './dom.js';
import { seedCategories, SEED_CATEGORIES, WALLET_IDS } from '../js/categories.js';
import { createTransaction } from '../js/transactions.js';
import { setBudget, getBudgets } from '../js/budgets.js';

const COMIDA = SEED_CATEGORIES[23].id;
const add = (amount) =>
  createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: COMIDA, type: 'expense', amount, date: '2026-12-10' });
const comidaRow = () => [...document.querySelectorAll('#report-content .bar-row')].find((r) => r.textContent.includes('Comida'));

beforeEach(async () => {
  localStorage.clear();
  loadIndex();
  await seedCategories();
});

describe('límites en el reporte', () => {
  it('sin límite: muestra el porcentaje del total y el botón para fijarlo', async () => {
    await add(100);
    await renderReport(2026, 12);
    const row = comidaRow();
    expect(row.textContent).toContain('Fijar límite');
    expect(row.querySelector('.budget-alert')).toBeNull();
  });

  it('por debajo del 60%: sin alerta, barra normal', async () => {
    await setBudget(COMIDA, 500);
    await add(200);
    await renderReport(2026, 12);
    const row = comidaRow();
    expect(row.textContent).toContain('Q200.00 de Q500.00 · 40%');
    expect(row.querySelector('.budget-alert')).toBeNull();
    expect(row.querySelector('.bar > span').className).toBe('expense');
  });

  it('al 60%: alerta de aviso y barra en color de aviso', async () => {
    await setBudget(COMIDA, 500);
    await add(300);
    await renderReport(2026, 12);
    const row = comidaRow();
    expect(row.querySelector('.budget-alert').textContent).toBe('Llevas el 60% del presupuesto');
    expect(row.querySelector('.budget-alert').className).toContain('warn');
    expect(row.querySelector('.bar > span').className).toBe('warn');
    expect(row.querySelector('.bar > span').style.width).toBe('60%');
  });

  it('por encima del límite: alerta de superado y barra llena', async () => {
    await setBudget(COMIDA, 500);
    await add(650);
    await renderReport(2026, 12);
    const row = comidaRow();
    expect(row.querySelector('.budget-alert').textContent).toBe('Superaste el presupuesto');
    expect(row.querySelector('.bar > span').className).toBe('over');
    expect(row.querySelector('.bar > span').style.width).toBe('100%');
  });

  it('el formulario guarda el límite y vuelve a dibujar el reporte', async () => {
    await add(150);
    await renderReport(2026, 12);
    const form = comidaRow().querySelector('form.budget-form');
    expect(form.hidden).toBe(true);
    form.querySelector('input').value = '400';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(async () => expect((await getBudgets()).get(COMIDA)).toBe(400));
    await vi.waitFor(() => expect(comidaRow().textContent).toContain('Q150.00 de Q400.00 · 37.5%'));
  });

  it('un monto inválido muestra el error y no guarda', async () => {
    await add(150);
    await renderReport(2026, 12);
    const form = comidaRow().querySelector('form.budget-form');
    form.querySelector('input').value = '';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(form.querySelector('.error').textContent).toBe('Escribe un monto mayor que 0.'));
    expect((await getBudgets()).has(COMIDA)).toBe(false);
  });
});
