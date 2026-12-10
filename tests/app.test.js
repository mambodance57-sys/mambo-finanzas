import { navigate, wireNav, renderHome, initApp } from '../js/app.js';
import { loadIndex } from './dom.js';
import { createTransaction } from '../js/transactions.js';
import { SEED_CATEGORIES, WALLET_IDS } from '../js/categories.js';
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
  it('muestra las tarjetas Personal y Academia con el balance del mes', async () => {
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[23].id, type: 'expense', amount: 30 });
    await createTransaction({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[0].id, type: 'income', amount: 1500 });
    await createTransaction({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[7].id, type: 'expense', amount: 500 });
    await renderHome();
    const [personal, academia] = [...document.querySelectorAll('#home-cards .wallet-card')];
    expect(personal.textContent).toContain('Personal');
    expect(personal.querySelector('.expense').textContent).toContain('Q30.00');
    expect(personal.querySelector('.balance').textContent).toContain('-Q30.00');
    expect(academia.textContent).toContain('Academia');
    expect(academia.querySelector('.income').textContent).toContain('Q1,500.00');
    expect(academia.querySelector('.balance').textContent).toContain('Q1,000.00');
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

describe('renderHome: balance y recientes', () => {
  it('el balance héroe suma ambas billeteras y muestra ingresos y gastos del mes', async () => {
    await createTransaction({ wallet_id: WALLET_IDS.Personal, category_id: SEED_CATEGORIES[23].id, type: 'expense', amount: 30.1 });
    await createTransaction({ wallet_id: WALLET_IDS.Academia, category_id: SEED_CATEGORIES[0].id, type: 'income', amount: 1500.2 });
    await renderHome();
    expect($('.hero-amount').textContent).toBe('Q1,470.10');
    expect($('.hero-stats').textContent).toContain('Q1,500.20');
    expect($('.hero-stats').textContent).toContain('Q30.10');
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

  it('Inicio trae los atajos Gasto e Ingreso', async () => {
    await renderHome();
    const [gasto, ingreso] = [...document.querySelectorAll('.actions .action')];
    expect(gasto.textContent).toContain('Gasto');
    expect(ingreso.textContent).toContain('Ingreso');
  });
});
