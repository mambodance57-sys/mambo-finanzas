import { renderHistory } from '../js/history.js';
import { loadIndex } from './dom.js';
import { seedCategories, SEED_CATEGORIES, WALLET_IDS } from '../js/categories.js';
import { createTransaction } from '../js/transactions.js';
import { localDate } from '../js/format.js';
import { setScope } from '../js/prefs.js';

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
  localStorage.clear();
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
  it('muestra el libro activo y el mes pedido, con monto con signo', async () => {
    await renderHistory(DEC);
    expect(rows()).toHaveLength(1);
    const [only] = rows();
    expect(only.textContent).toContain('2026-12-10');
    expect(only.textContent).toContain('Almuerzo');
    expect(only.querySelector('.amount').textContent).toBe('-Q25.00');
    expect(only.querySelector('.amount').classList.contains('expense')).toBe(true);
    expect(only.querySelector('.dot').dataset.wallet).toBe('Personal');
  });

  it('con Academia activa ve solo sus movimientos, ingresos en verde', async () => {
    setScope('Academia');
    await renderHistory(DEC);
    expect(rows()).toHaveLength(1);
    const [row] = rows();
    expect(row.textContent).toContain('Paquetes mensuales');
    expect(row.textContent).toContain('Paquete de Ana');
    expect(row.querySelector('.amount').textContent).toBe('+Q1,234.50');
    expect(row.querySelector('.amount').classList.contains('income')).toBe(true);
    expect(row.querySelector('.dot').dataset.wallet).toBe('Academia');
  });

  it('por defecto muestra el mes actual', async () => {
    await add({ date: localDate(new Date()), description: 'Hoy' });
    await renderHistory({});
    expect(rows().map((r) => r.textContent).join()).toContain('Hoy');
    expect(rows().map((r) => r.textContent).join()).not.toContain('Bus');
  });

  it('mes vacío = todos los registros del libro', async () => {
    await renderHistory({ month: '' });
    expect(rows()).toHaveLength(2); // Personal: Almuerzo y Bus
    setScope('Academia');
    await renderHistory({ month: '' });
    expect(rows()).toHaveLength(1);
  });

  it('filtra por categoría', async () => {
    await renderHistory({ month: '', category: SEED_CATEGORIES[23].id });
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Almuerzo');
  });

  it('los controles de filtro cambian la lista', async () => {
    await renderHistory({ month: '' });
    expect(rows()).toHaveLength(2);
    const cat = $('#history-filters select[name="category"]');
    cat.value = SEED_CATEGORIES[24].id;
    cat.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(rows()).toHaveLength(1));
    const month = $('#history-filters input[name="month"]');
    month.value = '2026-12';
    month.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(rows()).toHaveLength(0));
  });

  it('el selector Personal | Academia cambia el libro y deja las categorías de ese libro', async () => {
    await renderHistory(DEC);
    const changed = vi.fn();
    document.addEventListener('scopechange', changed, { once: true });
    $('#history-filters [data-scope="Academia"]').click();
    expect(changed).toHaveBeenCalledTimes(1); // app.js repinta la pantalla al oír este evento
    await renderHistory();
    expect(rows()[0].textContent).toContain('Paquetes mensuales');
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
    setScope('Academia');
    await add({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[0].id, type: 'income', date: '2026-12-01', description: 'Sin recibo' });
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
    setScope('Academia');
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

describe('borrar movimiento', () => {
  it('pide confirmación con el primer toque y borra con el segundo', async () => {
    await renderHistory(DEC);
    const before = rows().length;
    const btn = rows()[0].querySelector('button.del');
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe('¿Borrar?'));
    expect(rows().length).toBe(before);
    btn.click();
    await vi.waitFor(() => expect(rows().length).toBe(before - 1));
  });
});
