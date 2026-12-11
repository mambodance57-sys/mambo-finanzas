import { h } from './dom.js';
import { formatQ } from './format.js';
import { budgetLevel } from './budgets.js';

const CH = 120; // alto máximo de una cápsula, en px
const HOLD_MS = 420; // tiempo para pasar de "tocar" a "ajustar el límite"
const STEP = 10; // el límite se mueve de 10 en 10 quetzales

const short = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}K` : String(Math.round(n)));
const pctOf = (spent, limit) => Math.round((spent / limit) * 100);

// Columnas de gasto por categoría: la altura es el límite y el relleno lo gastado.
// cols: [{ id, name, icon, spent, limit? }]. Tocar selecciona (onSelect), mantener y arrastrar cambia el límite (onLimit).
export function renderChart(cols, { selected = null, onSelect, onLimit } = {}) {
  const scale = Math.max(1, ...cols.map((c) => Math.max(c.spent, c.limit ?? 0)));
  const heightOf = (c, limit = c.limit) => Math.max(40, ((limit || c.spent) / scale) * CH);
  let sel = selected;

  const root = h('div', { class: 'chart', id: 'chart' },
    cols.length ? cols.map((c, i) => column(c, i)) : h('p', { class: 'empty' }, 'Aún no hay gastos este mes'));

  function column(c, i) {
    const lv = budgetLevel(c.spent, c.limit);
    const th = heightOf(c);
    const track = h('div', { class: `track${c.limit ? '' : ' free'}`, style: `height:${th}px` },
      h('div', { class: `fill${lv === 'over' ? ' o' : lv === 'warn' ? ' w' : ''}`, style: `height:${Math.min(100, (c.spent / (c.limit || c.spent || 1)) * 100)}%` }));
    const col = h('button', {
      type: 'button', class: 'col', 'data-id': c.id, 'aria-pressed': String(sel === c.id), style: `--i:${i};--th:${th}px`,
      'aria-label': `${c.name}: ${formatQ(c.spent)}${c.limit ? ` de ${formatQ(c.limit)}` : ', sin límite'}`,
    },
    h('span', { class: 'a' }, short(c.spent)), track,
    c.limit && c.spent > c.limit ? h('span', { class: 'overtag' }, `+${short(c.spent - c.limit)}`) : null,
    h('span', { class: 'ico', 'aria-hidden': 'true' }, c.icon));
    if (sel === c.id) col.append(bubble(c));
    wire(col, c, track);
    return col;
  }

  function bubble(c, limit = c.limit, adjusting = false) {
    return h('div', { class: 'bubble', role: 'presentation' },
      h('span', {}, adjusting ? `Límite de ${c.name}` : c.name),
      h('b', {}, formatQ(adjusting ? limit : c.spent)),
      h('span', {}, adjusting ? `${pctOf(c.spent, limit)}% usado` : limit ? `${pctOf(c.spent, limit)}% de ${formatQ(limit)}` : 'sin límite'));
  }

  const dismiss = (col) => {
    const old = col.querySelector('.bubble');
    if (!old) return;
    old.classList.add('out');
    setTimeout(() => old.remove(), 200);
  };

  function select(id) {
    sel = sel === id ? null : id;
    for (const col of root.querySelectorAll('.col')) {
      const on = col.dataset.id === sel;
      col.setAttribute('aria-pressed', String(on));
      if (!on) dismiss(col);
      else if (!col.querySelector('.bubble')) col.append(bubble(cols.find((c) => c.id === sel)));
    }
    onSelect?.(sel);
  }

  function wire(col, c, track) {
    let press = null;
    let swallow = false; // tras ajustar, el "click" que sigue no debe seleccionar
    const finish = (commit) => {
      if (!press) return;
      clearTimeout(press.timer);
      const p = press;
      press = null;
      col.classList.remove('adj');
      if (p.mode === 'adj') {
        swallow = true;
        if (commit && p.value != null) onLimit?.(c.id, p.value);
        else render(col, c, track);
      }
    };
    const render = (el, cc, tr) => {
      tr.style.height = `${heightOf(cc)}px`;
      el.querySelector('.bubble')?.remove();
    };
    col.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      press = {
        y0: e.clientY, mode: 'wait', start: c.limit ?? Math.ceil(c.spent / STEP) * STEP + 100, value: null,
        timer: setTimeout(() => {
          press.mode = 'adj';
          col.classList.add('adj');
          try { navigator.vibrate?.(12); } catch { /* sin vibración */ }
          show();
        }, HOLD_MS),
      };
      try { col.setPointerCapture?.(e.pointerId); } catch { /* puntero ya liberado */ }
    });
    const show = () => {
      const v = press.value ?? press.start;
      col.querySelector('.bubble')?.remove();
      col.append(Object.assign(bubble(c, v, true), { style: 'animation:none' }));
    };
    col.addEventListener('pointermove', (e) => {
      if (!press) return;
      const dy = press.y0 - e.clientY;
      if (press.mode === 'wait' && Math.abs(dy) > 8) {
        clearTimeout(press.timer); // el dedo se movió antes de tiempo: es un desplazamiento, no un ajuste
        press = null;
        return;
      }
      if (press.mode === 'adj') {
        press.value = Math.max(STEP, Math.round((press.start + dy * 2.4) / STEP) * STEP);
        track.classList.remove('free');
        track.style.height = `${heightOf(c, press.value)}px`;
        show();
      }
    });
    col.addEventListener('pointerup', () => finish(true));
    col.addEventListener('pointercancel', () => finish(false));
    // En pantallas táctiles el navegador intenta desplazar la página: durante el ajuste se lo impedimos.
    col.addEventListener('touchmove', (e) => press?.mode === 'adj' && e.cancelable && e.preventDefault(), { passive: false });
    col.addEventListener('click', () => {
      if (swallow) return void (swallow = false);
      select(c.id);
    });
  }

  return root;
}
