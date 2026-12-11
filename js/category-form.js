import { h } from './dom.js';
import { addCategory } from './categories.js';

export const EMOJIS = ['🏷️', '🛒', '🍔', '☕', '🚌', '⛽', '🏠', '💡', '📱', '🎓', '🎁', '💃', '🎤', '🩺', '🐶', '👕'];
const val = (v) => (typeof v === 'function' ? v() : v);

// Formulario para crear una categoría. walletId y type pueden ser funciones (la hoja de registro los cambia sobre la marcha).
// Con typePicker el propio formulario deja elegir Gasto o Ingreso.
export function categoryForm({ walletId, type = 'expense', typePicker = false, onAdded }) {
  let chosenType = val(type);
  let icon = EMOJIS[0];
  const name = h('input', { name: 'cat-name', maxlength: 30, autocomplete: 'off', placeholder: 'Nombre de la categoría', 'aria-label': 'Nombre de la categoría' });
  const err = h('p', { class: 'error', role: 'alert' });
  const icons = h('div', { class: 'emos', role: 'group', 'aria-label': 'Ícono' },
    EMOJIS.map((e) =>
      h('button', {
        type: 'button', class: 'emo', 'aria-label': `Ícono ${e}`, 'aria-pressed': String(e === icon),
        onclick: () => {
          icon = e;
          for (const b of icons.children) b.setAttribute('aria-pressed', String(b.textContent === e));
        },
      }, e)));
  const types = typePicker
    ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Tipo' },
      [['expense', 'Gasto'], ['income', 'Ingreso']].map(([k, label]) =>
        h('button', {
          type: 'button', 'data-type': k, 'aria-pressed': String(k === chosenType),
          onclick: () => {
            chosenType = k;
            for (const b of types.children) b.setAttribute('aria-pressed', String(b.dataset.type === k));
          },
        }, label)))
    : null;

  return h('form', {
    class: 'cat-form',
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      try {
        const cat = await addCategory({ walletId: val(walletId), type: typePicker ? chosenType : val(type), name: name.value, icon });
        name.value = '';
        await onAdded?.(cat);
      } catch (ex) {
        err.textContent = ex.message;
      }
    },
  }, types, name, icons, err, h('button', { type: 'submit', class: 'ghost strong' }, 'Agregar categoría'));
}
