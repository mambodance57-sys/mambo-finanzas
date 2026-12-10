import { h } from './dom.js';
import { dbGetUnsynced } from './db.js';
import { getUser, signIn, signOut } from './supabase.js';
import { isOnline, syncToServer, syncFromServer } from './sync.js';

export const VERSION = '1.0.0';

export async function renderSettings() {
  const root = document.getElementById('settings-content');
  let user = null;
  try {
    user = await getUser();
  } catch {
    // sin conexión y sin la librería en caché: se trata como sin sesión
  }
  const msg = h('p', { class: 'msg', role: 'status' });
  const say = (text, bad = false) => {
    msg.textContent = text;
    msg.classList.toggle('error', bad);
  };
  const version = h('p', { class: 'version' }, `MamboFinanzas v${VERSION}`);

  if (!user) {
    const email = h('input', { type: 'email', name: 'email', required: true, placeholder: 'tu@correo.com', autocomplete: 'email', 'aria-label': 'Correo' });
    const btn = h('button', { type: 'submit', class: 'primary' }, 'Enviarme el enlace');
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (!email.value.trim()) return say('Escribe tu correo.', true);
        if (!isOnline()) return say('Sin conexión: necesitas internet para recibir el enlace.', true);
        btn.disabled = true;
        say('Enviando…');
        try {
          await signIn(email.value.trim());
          say('Revisa tu correo: te enviamos un enlace para entrar.');
        } catch (err) {
          say(`No se pudo enviar el enlace: ${err.message}`, true);
        } finally {
          btn.disabled = false;
        }
      },
    }, h('p', {}, 'Entra con tu correo: te enviaremos un enlace mágico, sin contraseña.'), email, btn);
    root.replaceChildren(form, msg, version);
    return;
  }

  const pending = h('p', {});
  const countPending = async () => (pending.textContent = `Pendientes de enviar: ${(await dbGetUnsynced('transactions')).length}`);
  await countPending();
  const syncBtn = h('button', {
    id: 'settings-sync', type: 'button', class: 'primary',
    onclick: async () => {
      if (!isOnline()) return say('Sin conexión: se sincronizará cuando vuelva el internet.', true);
      syncBtn.disabled = true;
      say('Sincronizando…');
      try {
        const { synced, failed } = await syncToServer();
        const pulled = await syncFromServer();
        say(`Enviados: ${synced} · Fallidos: ${failed} · Descargados: ${pulled}`);
        await countPending();
        document.dispatchEvent(new CustomEvent('datasynced'));
      } catch (err) {
        say(`Error al sincronizar: ${err.message}`, true);
      } finally {
        syncBtn.disabled = false;
      }
    },
  }, 'Sincronizar ahora');
  const outBtn = h('button', {
    id: 'settings-signout', type: 'button', class: 'ghost',
    onclick: async () => {
      try {
        await signOut();
        await renderSettings();
      } catch (err) {
        say(`No se pudo cerrar sesión: ${err.message}`, true);
      }
    },
  }, 'Cerrar sesión');

  root.replaceChildren(h('p', {}, 'Sesión: ', h('strong', {}, user.email)), pending, syncBtn, msg, outBtn, version);
}
