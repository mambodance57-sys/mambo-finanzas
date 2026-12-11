import { h } from './dom.js';
import { dbGetUnsynced } from './db.js';
import { getUser, signIn, signOut, verifyCode } from './supabase.js';
import { isOnline, syncToServer, syncFromServer } from './sync.js';
import { WALLET_IDS, getCategoriesByWallet, deleteCategory } from './categories.js';
import { getTransactions } from './transactions.js';
import { ALERT_LEVELS, getAcademia, getAlert, getScope, getTheme, setAcademia, setAlert, setTheme } from './prefs.js';
import { categoryForm } from './category-form.js';
import { scopeBar, toast } from './ui.js';

function sendErrorText(err) {
  if (err.status === 429 || err.code?.includes('rate_limit') || /rate limit/i.test(err.message ?? '')) {
    return 'Se alcanzó el límite de correos por ahora. Usa el código de 6 dígitos del correo que ya te llegó, o espera una hora para pedir otro.';
  }
  return `No se pudo enviar el enlace: ${err.message}`;
}

export const VERSION = '1.0.0';

// Un grupo de botones donde solo uno está activo (tema, alerta).
const choice = (label, options, current, onPick) =>
  h('div', { class: 'seg', role: 'group', 'aria-label': label, style: `--n:${options.length};--pos:${Math.max(0, options.findIndex(([v]) => v === current))}` },
    options.map(([value, text]) =>
      h('button', { type: 'button', 'data-value': String(value), 'aria-pressed': String(value === current), onclick: () => onPick(value) }, text)));

// Categorías del libro activo, tema y alerta. Se ve con o sin sesión: todo vive en este dispositivo.
async function preferences() {
  const scope = getScope();
  const walletId = WALLET_IDS[scope];
  const box = h('div', { id: 'prefs', class: 'prefs' });
  const txs = await getTransactions({ wallet_id: walletId });

  async function paint() {
    const cats = await getCategoriesByWallet(walletId);
    const list = (type, title) => {
      const rows = cats.filter((c) => c.type === type);
      return [h('h3', {}, title), h('ul', { class: 'cat-list' }, rows.map((c) => {
        const n = txs.filter((t) => t.category_id === c.id).length;
        const del = h('button', {
          type: 'button', class: 'del', 'data-id': c.id, 'aria-label': `Eliminar categoría ${c.name}`, disabled: rows.length <= 1,
          onclick: async () => {
            if (!del.classList.contains('arm')) { // primer toque: pedir confirmación
              del.classList.add('arm');
              del.textContent = '¿Seguro?';
              setTimeout(() => del.isConnected && (del.classList.remove('arm'), (del.textContent = 'Eliminar')), 3000);
              return;
            }
            try {
              const r = await deleteCategory(c.id);
              txs.forEach((t) => t.category_id === c.id && (t.category_id = r.target.id));
              toast(r.moved ? `«${c.name}» eliminada · ${r.moved === 1 ? '1 movimiento pasó' : `${r.moved} movimientos pasaron`} a «${r.target.name}»` : `«${c.name}» eliminada`);
              await paint();
            } catch (err) {
              toast(err.message, 'over');
            }
          },
        }, 'Eliminar');
        return h('li', { class: 'crow' },
          h('span', { class: 'avatar', 'aria-hidden': 'true' }, c.icon),
          h('div', { class: 'tx-main' }, h('span', { class: 'tx-cat' }, c.name), h('span', { class: 'desc' }, n ? `${n} movimiento${n > 1 ? 's' : ''}` : 'sin movimientos')),
          del);
      }))];
    };
    box.replaceChildren(
      h('section', { class: 'panel' },
        h('h2', {}, `Categorías de ${scope}`),
        h('p', {}, 'Cada libro tiene las suyas. Si eliminas una con movimientos, estos pasan a «Otros» (o a la primera que quede).'),
        list('expense', 'Gastos'), list('income', 'Ingresos'),
        categoryForm({ walletId, typePicker: true, onAdded: async (cat) => { toast(`Categoría «${cat.name}» agregada`); await paint(); } })),
      h('section', { class: 'panel' },
        h('h2', {}, 'Apariencia'),
        choice('Tema', [['light', 'Claro'], ['dark', 'Oscuro']], getTheme(), (v) => { setTheme(v); paint(); })),
      h('section', { class: 'panel' },
        h('h2', {}, 'Libros'),
        h('p', {}, 'Academia es para la escuela de baile. Si no la usas, ocúltala y verás sólo tus gastos personales.'),
        choice('Libros visibles', [[true, 'Personal y Academia'], [false, 'Solo Personal']], getAcademia(), (v) => { setAcademia(v); paint(); })),
      h('section', { class: 'panel' },
        h('h2', {}, 'Alerta de presupuesto'),
        h('p', {}, 'Avisa cuando una categoría llega a este porcentaje de su límite.'),
        choice('Umbral de alerta', ALERT_LEVELS.map((a) => [a, `${Math.round(a * 100)}%`]), getAlert(), (v) => { setAlert(v); paint(); })));
  }
  await paint();
  return box;
}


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
    const email = h('input', { type: 'email', name: 'email', required: true, placeholder: 'tu@correo.com', autocomplete: 'email', inputmode: 'email', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, enterkeyhint: 'send', 'aria-label': 'Correo' });
    const btn = h('button', { type: 'submit', class: 'primary' }, 'Enviarme el enlace');
    let cooldown = 0;
    const paint = () => {
      btn.textContent = cooldown ? `Espera ${cooldown} s` : 'Enviarme el enlace';
      btn.disabled = cooldown > 0;
    };
    const startCooldown = (seconds) => {
      cooldown = seconds;
      paint();
      const timer = setInterval(() => {
        cooldown -= 1;
        paint();
        if (cooldown <= 0) clearInterval(timer);
      }, 1000);
    };
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (!email.value.trim()) return say('Escribe tu correo.', true);
        if (!isOnline()) return say('Sin conexión: necesitas internet para recibir el enlace.', true);
        if (cooldown > 0) return;
        btn.disabled = true;
        say('Enviando…');
        try {
          await signIn(email.value.trim());
          say('Revisa tu correo: toca el enlace o escribe aquí el código de 6 dígitos.');
          codeRow.hidden = false;
          startCooldown(60);
        } catch (err) {
          say(sendErrorText(err), true);
          paint();
        }
      },
    }, h('p', {}, 'Entra con tu correo: te enviaremos un enlace mágico, sin contraseña.'), email, btn);
    const code = h('input', { name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8, placeholder: 'Código del correo', 'aria-label': 'Código del correo' });
    const codeBtn = h('button', {
      type: 'button', class: 'ghost',
      onclick: async () => {
        if (!code.value.trim()) return say('Escribe el código que llegó a tu correo.', true);
        codeBtn.disabled = true;
        try {
          await verifyCode(email.value.trim(), code.value.trim());
          await renderSettings();
          document.dispatchEvent(new CustomEvent('datasynced'));
        } catch (err) {
          say(`Código incorrecto o vencido: ${err.message}`, true);
        } finally {
          codeBtn.disabled = false;
        }
      },
    }, 'Entrar con código');
    const codeRow = h('div', { class: 'code-row', hidden: true }, code, codeBtn);
    form.append(codeRow);
    root.replaceChildren(scopeBar(), form, msg, await preferences(), version);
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

  root.replaceChildren(scopeBar(), h('p', {}, 'Sesión: ', h('strong', {}, user.email)), pending, syncBtn, msg, outBtn, await preferences(), version);
}
