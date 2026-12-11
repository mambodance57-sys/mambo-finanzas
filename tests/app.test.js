import { navigate, wireNav, renderHome, initApp } from '../js/app.js';
import { loadIndex } from './dom.js';
import { createTransaction } from '../js/transactions.js';
import { SEED_CATEGORIES, WALLET_IDS, seedCategories } from '../js/categories.js';
import { setScope } from '../js/prefs.js';
import { setBudget } from '../js/budgets.js';
import { dbGetAll } from '../js/db.js';

const h = vi.hoisted(() => ({ user: null, online: true, push: null, pull: null, auto: null }));
vi.mock('../js/supabase.js', () => ({
  getUser: async () => h.user,
  getSupabase: async () => ({}),
  signIn: async () => {},
  signOut: async () => {},
}));
vi.mock('../js/sync.js', () => ({
  isOnline: () => h.online,
  syncToServer: (...a) => h.push(...a),
  syncFromServer: (...a) => h.pull(...a),
  startAutoSync: (...a) => h.auto(...a),
}));
vi.mock('../js/photos.js', () => ({ getReceiptUrl: async () => 'x', capturePhoto: async () => null, compressImage: async () => null }));

const $ = (s) => document.querySelector(s);
const visible = () => [...document.querySelectorAll('.screen')].filter((s) => !s.hidden).map((s) => s.id);

beforeEach(() => {
  localStorage.clear();
  loadIndex();
  h.user = { id: 'u1', email: 'a@b.c' };
  h.online = true;
  h.push = vi.fn(async () => ({ synced: 0, failed: 0 }));
  h.pull = vi.fn(async () => 0);
  h.auto = vi.fn();
});
afterEach(() => {
  delete navigator.serviceWorker;
});

describe('navigate', () => {
  it('muestra solo la pantalla pedida y marca el botón activo', () => {
    navigate('history');
    expect(visible()).toEqual(['screen-history']);
    expect($('#screen-history').classList.contains('active')).toBe(true);
    expect($('#screen-home').classList.contains('active')).toBe(false);
    expect($('[data-nav="history"]').getAttribute('aria-current')).toBe('page');
    expect($('[data-nav="home"]').hasAttribute('aria-current')).toBe(false);
  });

  it('emite screenchange con el nombre de la pantalla', () => {
    const seen = vi.fn();
    document.addEventListener('screenchange', seen, { once: true });
    navigate('report');
    expect(seen.mock.calls[0][0].detail).toEqual({ screen: 'report' });
  });

  it('ignora pantallas que no existen', () => {
    navigate('home');
    navigate('inexistente');
    expect(visible()).toEqual(['screen-home']);
  });

  it('wireNav hace que la barra inferior navegue', () => {
    wireNav();
    $('[data-nav="settings"]').click();
    expect(visible()).toEqual(['screen-settings']);
  });
});

describe('renderHome', () => {
  beforeEach(async () => {
    await seedCategories();
  });

  it('muestra solo el libro activo, con su balance del mes', async () => {
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[23].id, type: 'expense', amount: 30 });
    await createTransaction({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[0].id, type: 'income', amount: 1500 });
    await createTransaction({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[7].id, type: 'expense', amount: 500 });
    await renderHome();
    expect($('.hero-amount').textContent).toBe('Q30.00');
    expect($('.hero-stats').textContent).toContain('-Q30.00');
    expect($('.month-label').textContent).toContain('Personal');
    setScope('Academia');
    await renderHome();
    expect($('.hero-amount').textContent).toBe('Q500.00');
    expect($('.hero-stats').textContent).toContain('Q1,500.00');
    expect($('.hero-stats').textContent).toContain('Q1,000.00');
  });

  it('el selector Personal | Academia cambia de libro y repinta', async () => {
    await initApp();
    await createTransaction({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[7].id, type: 'expense', amount: 77 });
    await vi.waitFor(() => expect($('#home-cards [data-scope="Academia"]')).not.toBeNull());
    $('#home-cards [data-scope="Academia"]').click();
    await vi.waitFor(() => expect($('.hero-amount').textContent).toBe('Q77.00'));
    expect($('#home-cards [data-scope="Academia"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('dibuja una cápsula por categoría con gasto y el límite marca el color', async () => {
    const COMIDA = SEED_CATEGORIES[23].id;
    await setBudget(COMIDA, 100);
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: COMIDA, type: 'expense', amount: 70 });
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[24].id, type: 'expense', amount: 10 });
    await renderHome();
    const cols = [...document.querySelectorAll('#chart .col')];
    expect(cols).toHaveLength(2);
    expect(cols[0].dataset.id).toBe(COMIDA);
    expect(cols[0].querySelector('.fill').classList.contains('w')).toBe(true); // 70% ≥ 60%
    expect(cols[1].querySelector('.track').classList.contains('free')).toBe(true); // sin límite
  });

  it('tocar una cápsula muestra la burbuja y filtra los recientes', async () => {
    const COMIDA = SEED_CATEGORIES[23].id;
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: COMIDA, type: 'expense', amount: 70 });
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[24].id, type: 'expense', amount: 10 });
    await renderHome();
    expect(document.querySelectorAll('#home-recent li.tx')).toHaveLength(2);
    $(`#chart .col[data-id="${COMIDA}"]`).click();
    expect($('#chart .bubble').textContent).toContain('Q70.00');
    expect(document.querySelectorAll('#home-recent li.tx')).toHaveLength(1);
    $(`#chart .col[data-id="${COMIDA}"]`).click();
    expect(document.querySelectorAll('#home-recent li.tx')).toHaveLength(2);
  });
});

describe('initApp', () => {
  it('siembra las categorías, sincroniza al abrir y deja Inicio visible', async () => {
    await initApp();
    expect((await dbGetAll('categories')).length).toBe(28);
    expect(visible()).toEqual(['screen-home']);
    expect(h.auto).toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledTimes(1);
    expect(h.pull).toHaveBeenCalledTimes(1);
  });

  it('sin sesión lleva a Configuración y no sincroniza', async () => {
    h.user = null;
    await initApp();
    expect(visible()).toEqual(['screen-settings']);
    expect(h.push).not.toHaveBeenCalled();
  });

  it('sin conexión abre igual y no intenta sincronizar', async () => {
    h.online = false;
    await initApp();
    expect(visible()).toEqual(['screen-home']);
    expect(h.push).not.toHaveBeenCalled();
  });

  it('un fallo de sincronización no rompe el arranque', async () => {
    h.pull = vi.fn(async () => Promise.reject(new Error('boom')));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(initApp()).resolves.not.toThrow();
    expect(visible()).toEqual(['screen-home']);
  });

  it('al abrir Historial lo dibuja', async () => {
    await initApp();
    navigate('history');
    await vi.waitFor(() => expect($('#history-list').textContent).toContain('No hay registros'));
  });

  it('al guardar un movimiento refresca Inicio y sincroniza', async () => {
    await initApp();
    h.push.mockClear();
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[23].id, type: 'expense', amount: 42 });
    document.dispatchEvent(new CustomEvent('transactionsaved'));
    await vi.waitFor(() => expect($('#home-cards').textContent).toContain('Q42.00'));
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledTimes(1));
  });

  it('registra el service worker y reacciona al mensaje SYNC', async () => {
    let onMessage;
    const reg = { sync: { register: vi.fn(async () => {}) } };
    const sw = {
      register: vi.fn(async () => reg),
      addEventListener: vi.fn((type, fn) => type === 'message' && (onMessage = fn)),
    };
    Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
    await initApp();
    expect(sw.register).toHaveBeenCalledWith('sw.js');
    h.push.mockClear();
    onMessage({ data: { type: 'SYNC' } });
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledTimes(1));
    // guardar algo pide una sincronización en segundo plano
    document.dispatchEvent(new CustomEvent('transactionsaved'));
    await vi.waitFor(() => expect(reg.sync.register).toHaveBeenCalledWith('sync-transactions'));
  });
});

describe('renderChart', () => {
  it('repintar con una cápsula ya elegida conserva la burbuja (sin error de inicialización)', async () => {
    const { renderChart } = await import('../js/chart.js');
    const chart = renderChart([{ id: 'a', name: 'Comida', icon: '🍽️', spent: 50, limit: 100 }], { selected: 'a' });
    expect(chart.querySelector('.col[aria-pressed="true"] .bubble').textContent).toContain('Q50.00');
  });
});

describe('renderHome: recientes', () => {
  beforeEach(async () => {
    await seedCategories();
  });

  it('lista los 5 movimientos más recientes y trae el aviso si no hay ninguno', async () => {
    await renderHome();
    expect($('#home-recent').textContent).toContain('Aún no hay movimientos');
    for (let d = 1; d <= 7; d++) {
      await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[23].id, type: 'expense', amount: d, date: `2026-12-0${d}` });
    }
    await renderHome();
    const rows = [...document.querySelectorAll('#home-recent li.tx')];
    expect(rows).toHaveLength(5);
    expect(rows[0].querySelector('.amount').textContent).toBe('-Q7.00');
  });

  it('un gasto que cruza el umbral del límite avisa con un toast', async () => {
    await initApp();
    const COMIDA = SEED_CATEGORIES[23].id;
    await setBudget(COMIDA, 100);
    const tx = await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: COMIDA, type: 'expense', amount: 65 });
    document.dispatchEvent(new CustomEvent('transactionsaved', { detail: tx }));
    await vi.waitFor(() => expect($('#toast').textContent).toContain('65%'));
    expect($('#toast').className).toContain('warn');
  });
});
