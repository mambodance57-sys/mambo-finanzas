// Construye elementos sin interpretar HTML: los strings hijos siempre son texto (seguro con datos del usuario).
// h('button', { class: 'x', onclick: fn, 'data-id': 3 }, 'Texto', otroNodo)
export function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter((c) => c != null && c !== false));
  return n;
}
