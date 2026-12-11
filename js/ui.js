import { h } from './dom.js';
import { SCOPES, getScope, setScope } from './prefs.js';

// Selector Personal | Academia que va al inicio de cada pantalla. El cambio lo atiende app.js (evento scopechange).
export function scopeBar() {
  const cur = getScope();
  return h('div', { class: 'seg scope', role: 'group', 'aria-label': 'Libro', style: `--n:${SCOPES.length};--pos:${SCOPES.indexOf(cur)}` },
    SCOPES.map((name) =>
      h('button', { type: 'button', 'data-scope': name, 'aria-pressed': String(name === cur), onclick: () => setScope(name) }, name)));
}

// Aviso breve que aparece con un rebote y se va solo.
let timer;
export function toast(msg, kind = '') {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  clearTimeout(timer);
  el.textContent = msg;
  el.className = `on ${kind}`.trim();
  timer = setTimeout(() => {
    el.classList.add('out');
    timer = setTimeout(() => (el.className = ''), 230);
  }, 2800);
}
