import { renderHistory } from '../js/history.js';
import { loadIndex } from './dom.js';
import { seedCategories, SEED_CATEGORIES, WALLET_IDS } from '../js/categories.js';
import { createTransaction } from '../js/transactions.js';
import { localDate } from '../js/format.js';

const h = vi.hoisted(() => ({ url: null }));
vi.mock('../js/photos.js', () => ({ getReceiptUrl: (...a) => h.url(...a) }));

const $ = (s) => document.querySelector(s);
const rows = () => [...document.querySelectorAll('#history-list li.tx')];
const DEC = { month: '2026-12' };
const add = (over) =>
  createTransaction({
    wallet_id: WALLET_IDS.Personal,
    category_id: SEED_CATEGORIES[23].id, // Comida
    type: 'expense',
    amount: 25,
    date: '2026-12-10',
    ...over,
  });

beforeEach(async () => {
  loadIndex();
  await seedCategories();
  h.url = vi.fn(async () => 'https://signed/recibo');
  await add({ description: 'Almuerzo' });
  await add({
    wallet_id: WALLET_IDS.Academia,
    category_id: SEED_CATEGORIES[0].id, // Paquetes mensuales
    type: 'income',
    amount: 1234.5,
    date: '2026-12-12',
    description: 'Paquete de Ana',
    receipt_url: 'u1/x.jpg',
  });
  await add({ category_id: SEED_CATEGORIES[24].id, amount: 7, date: '2026-11-30', description: 'Bus' });
});
afterEach(() => vi.restoreAllMocks());

describe('renderHistory', () => {
  it('muestra el mes pedido, más reciente primero, con monto con signo y color', async () => {
    await renderHistory(DEC);
    expect(rows()).toHaveLength(2);
    const [first, second] = rows();
    expect(first.textContent).toContain('2026-12-12');
    expect(first.textContent).toContain('Paquetes mensuales');
    expect(first.textContent).toContain('Paquete de Ana');
    expect(first.querySelector('.amount').textContent).toBe('+Q1,234.50');
    expect(first.querySelector('.amount').classList.contains('income')).toBe(true);
    expect(second.querySelector('.amount').textContent).toBe('-Q25.00');
    expect(second.querySelector('.amount').classList.contains('expense')).toBe(true);
    expect(first.querySelector('.dot').dataset.wallet).toBe('Academia');
    expect(second.querySelector('.dot').dataset.wallet).toBe('Personal');
  });

  it('por defecto muestra el mes actual', async () => {
    await add({ date: localDate(new Date()), description: 'Hoy' });
    await renderHistory({});
    expect(rows().map((r) => r.textContent).join()).toContain('Hoy');
    expect(rows().map((r) => r.textContent).join()).not.toContain('Bus');
  });

  it('mes vacío = todos los registros', async () => {
    await renderHistory({ month: '' });
    expect(rows()).toHaveLength(3);
  });

  it('filtra por billetera y por categoría', async () => {
    await renderHistory({ ...DEC, wallet: WALLET_IDS.Academia });
    expect(rows()).toHaveLength(1);
    await renderHistory({ month: '', category: SEED_CATEGORIES[23].id });
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Almuerzo');
  });

  it('los controles de filtro cambian la lista', async () => {
    await renderHistory(DEC);
    const wallet = $('#history-filters select[name="wallet"]');
    wallet.value = WALLET_IDS.Academia;
    wallet.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(rows()).toHaveLength(1));

    const month = $('#history-filters input[name="month"]');
    month.value = '';
    month.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect($('#history-filters input[name="month"]').value).toBe(''));
    // con "todos los meses" sigue la billetera elegida
    expect(rows()).toHaveLength(1);
  });

  it('las categorías del filtro dependen de la billetera', async () => {
    await renderHistory({ ...DEC, wallet: WALLET_IDS.Academia });
    const opts = [...document.querySelectorAll('#history-filters select[name="category"] option')];
    expect(opts).toHaveLength(1 + 13);
  });

  it('estado vacío', async () => {
    await renderHistory({ month: '2020-01' });
    expect(rows()).toHaveLength(0);
    expect($('#history-list').textContent).toContain('No hay registros');
  });

  it('no interpreta HTML de la descripción', async () => {
    await add({ description: '<img src=x onerror=alert(1)><b>hola</b>' });
    await renderHistory(DEC);
    expect(document.querySelector('#history-list img')).toBeNull();
    expect(document.querySelector('#history-list b')).toBeNull();
    expect($('#history-list').textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('solo muestra 📎 si hay recibo y abre la URL firmada', async () => {
    const win = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(win);
    await renderHistory(DEC);
    const [conRecibo, sinRecibo] = rows();
    expect(sinRecibo.querySelector('.receipt')).toBeNull();
    conRecibo.querySelector('.receipt').click();
    await vi.waitFor(() => expect(win.location.href).toBe('https://signed/recibo'));
    expect(h.url).toHaveBeenCalledWith('u1/x.jpg');
  });

  it('si falla la URL firmada cierra la ventana y avisa', async () => {
    const win = { location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(win);
    h.url = vi.fn(async () => Promise.reject(new Error('Sin conexión')));
    await renderHistory(DEC);
    const btn = rows()[0].querySelector('.receipt');
    btn.click();
    await vi.waitFor(() => expect(win.close).toHaveBeenCalled());
    expect(btn.title).toContain('Sin conexión');
  });
});
