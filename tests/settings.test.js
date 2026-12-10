import { renderSettings, VERSION } from '../js/settings.js';
import { loadIndex } from './dom.js';
import { dbPut } from '../js/db.js';

const h = vi.hoisted(() => ({
  user: null,
  signIn: null,
  signOut: null,
  online: true,
  push: null,
  pull: null,
}));
vi.mock('../js/supabase.js', () => ({
  getUser: async () => h.user,
  signIn: (...a) => h.signIn(...a),
  signOut: (...a) => h.signOut(...a),
}));
vi.mock('../js/sync.js', () => ({
  isOnline: () => h.online,
  syncToServer: (...a) => h.push(...a),
  syncFromServer: (...a) => h.pull(...a),
}));

const $ = (s) => document.querySelector(s);
const box = () => $('#settings-content').textContent;

beforeEach(() => {
  loadIndex();
  h.user = null;
  h.online = true;
  h.signIn = vi.fn(async () => {});
  h.signOut = vi.fn(async () => {});
  h.push = vi.fn(async () => ({ synced: 2, failed: 1 }));
  h.pull = vi.fn(async () => 40);
});

describe('settings sin sesión', () => {
  it('muestra el formulario de enlace mágico y la versión', async () => {
    await renderSettings();
    expect($('#settings-content input[type="email"]')).not.toBeNull();
    expect(box()).toContain(VERSION);
    expect($('#settings-sync')).toBeNull();
  });

  it('envía el enlace, deshabilita el botón mientras tanto y confirma', async () => {
    let done;
    h.signIn = vi.fn(() => new Promise((r) => (done = r)));
    await renderSettings();
    $('input[type="email"]').value = 'jonatan@example.com';
    $('#settings-content form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(h.signIn).toHaveBeenCalledWith('jonatan@example.com'));
    expect($('#settings-content form button').disabled).toBe(true);
    done();
    await vi.waitFor(() => expect(box()).toMatch(/revisa tu correo/i));
    expect($('#settings-content form button').disabled).toBe(false);
  });

  it('muestra el error y vuelve a habilitar el botón', async () => {
    h.signIn = vi.fn(async () => Promise.reject(new Error('Email rate limit exceeded')));
    await renderSettings();
    $('input[type="email"]').value = 'a@b.c';
    $('#settings-content form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(box()).toContain('Email rate limit exceeded'));
    expect($('#settings-content form button').disabled).toBe(false);
  });

  it('sin conexión no intenta enviar y lo explica', async () => {
    h.online = false;
    await renderSettings();
    $('input[type="email"]').value = 'a@b.c';
    $('#settings-content form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(box()).toMatch(/sin conexión/i));
    expect(h.signIn).not.toHaveBeenCalled();
  });
});

describe('settings con sesión', () => {
  beforeEach(() => {
    h.user = { id: 'u1', email: 'jonatan@example.com' };
  });

  it('muestra el correo y los pendientes de envío', async () => {
    await dbPut('transactions', { id: 'a', is_synced: false });
    await dbPut('transactions', { id: 'b', is_synced: true });
    await renderSettings();
    expect(box()).toContain('jonatan@example.com');
    expect(box()).toMatch(/pendientes.*1/i);
    expect($('input[type="email"]')).toBeNull();
  });

  it('"Sincronizar ahora" sube, baja y muestra los conteos', async () => {
    const synced = vi.fn();
    document.addEventListener('datasynced', synced);
    await renderSettings();
    $('#settings-sync').click();
    await vi.waitFor(() => expect(box()).toContain('Enviados: 2'));
    expect(box()).toContain('Fallidos: 1');
    expect(h.push).toHaveBeenCalled();
    expect(h.pull).toHaveBeenCalled();
    expect(synced).toHaveBeenCalled();
    document.removeEventListener('datasynced', synced);
  });

  it('sin conexión avisa y no sincroniza', async () => {
    h.online = false;
    await renderSettings();
    $('#settings-sync').click();
    await vi.waitFor(() => expect(box()).toMatch(/sin conexión/i));
    expect(h.push).not.toHaveBeenCalled();
  });

  it('un error de sincronización se muestra', async () => {
    h.pull = vi.fn(async () => Promise.reject(new Error('JWT expired')));
    await renderSettings();
    $('#settings-sync').click();
    await vi.waitFor(() => expect(box()).toContain('JWT expired'));
    expect($('#settings-sync').disabled).toBe(false);
  });

  it('cerrar sesión vuelve al formulario', async () => {
    await renderSettings();
    h.signOut = vi.fn(async () => {
      h.user = null;
    });
    $('#settings-signout').click();
    await vi.waitFor(() => expect($('#settings-content input[type="email"]')).not.toBeNull());
    expect(h.signOut).toHaveBeenCalled();
  });
});
