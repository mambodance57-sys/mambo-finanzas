// Lente de vidrio de la barra inferior: un resorte real (masa-resorte-amortiguador) mueve la lente,
// se estira con la velocidad (squash & stretch), se infla al tocarla y, al soltarla, la inercia decide a qué pestaña cae.
// El aumento es óptico: dentro de la lente hay una copia ampliada de las pestañas, alineada con las de abajo.
const PAD = 5; // margen interno de la barra, px
const MAG = 1.22; // aumento del contenido bajo la lente
const K = 320; // rigidez del resorte
const C = 22; // amortiguación: ζ ≈ 0.61, rebasa un poco y se asienta
const SK = 420; // resorte del "inflado" al tocar
const SC = 24;

let wrap, lens, clone, tabs;
let slot = 0;
let n = 4;
let x = PAD; let v = 0; let target = PAD; // posición (px), velocidad (px/s) y destino
let s = 1; let sv = 0; let st = 1; // escala y su resorte
let raf = 0; let last = 0;
let onPick = () => {};
const reduce = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clamp = (a, lo, hi) => Math.min(hi, Math.max(lo, a));

function paint() {
  const stretch = clamp(Math.abs(v) / 3400, 0, 0.12); // se alarga en el sentido del movimiento
  lens.style.transform = `translate3d(${x}px,0,0) scale(${s * (1 + stretch)},${s * (1 - stretch * 0.55)})`;
  clone.style.transform = `translate3d(${PAD - x}px,0,0)`; // el contenido ampliado no se mueve con la lente
}

function tick(now) {
  const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
  last = now;
  for (let i = 0; i < 2; i++) { // dos subpasos: estable aunque el cuadro tarde
    const h = dt / 2;
    v += (-K * (x - target) - C * v) * h;
    x += v * h;
    sv += (-SK * (s - st) - SC * sv) * h;
    s += sv * h;
  }
  paint();
  const resting = Math.abs(v) < 4 && Math.abs(x - target) < 0.15 && Math.abs(sv) < 0.02 && Math.abs(s - st) < 0.002;
  if (resting) {
    x = target; v = 0; s = st; sv = 0;
    paint();
    raf = 0;
  } else {
    raf = requestAnimationFrame(tick);
  }
}

function run() {
  if (raf || !globalThis.requestAnimationFrame) return;
  last = performance.now();
  raf = requestAnimationFrame(tick);
}

const slotX = (i) => PAD + i * slot;
const nearest = (px) => clamp(Math.round((px - PAD) / slot), 0, n - 1);

// Lleva la lente a la pestaña i con el resorte (o de golpe si instant o si el usuario pidió menos movimiento).
export function lensTo(i, { instant = false } = {}) {
  if (!lens || !slot) return;
  target = slotX(clamp(i, 0, n - 1));
  if (instant || reduce() || !globalThis.requestAnimationFrame) {
    x = target; v = 0; s = st = 1; sv = 0;
    paint();
    return;
  }
  run();
}

function measure() {
  const w = wrap.getBoundingClientRect().width;
  n = tabs.length;
  slot = w > 0 ? (w - PAD * 2) / n : 0;
  wrap.style.setProperty('--slot', `${slot}px`);
  wrap.style.setProperty('--dockw', `${slot * n}px`);
  wrap.style.setProperty('--mag', String(MAG));
}

// current: índice de la pestaña activa; pick(i): se llama al soltar la lente sobre otra pestaña.
export function initLens(current, pick) {
  wrap = document.getElementById('dockwrap');
  lens = document.getElementById('lens');
  if (!wrap || !lens || lens.dataset.ready) return;
  lens.dataset.ready = '1';
  onPick = pick;
  tabs = [...wrap.querySelectorAll('[data-nav]')];
  clone = lens.querySelector('.clone');
  // Copia visual (sin botones, oculta a lectores de pantalla) de las pestañas, para ampliarla dentro de la lente.
  clone.replaceChildren(...tabs.map((b) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    for (const c of b.children) cell.append(c.cloneNode(true));
    return cell;
  }));
  measure();
  lensTo(current, { instant: true });
  if (globalThis.ResizeObserver) new ResizeObserver(() => { measure(); lensTo(nearest(target), { instant: true }); }).observe(wrap);

  let drag = null;
  let swallow = false;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const onLens = lens.contains(e.target);
    drag = { x0: e.clientX, moved: false, grab: onLens ? e.clientX - wrap.getBoundingClientRect().left - x - slot / 2 : 0 };
    if (onLens) { st = 1.14; run(); } // el vidrio se infla bajo el dedo
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved) {
      if (Math.abs(e.clientX - drag.x0) < 8) return;
      drag.moved = true;
      st = 1.14;
      lens.classList.add('drag');
      try { wrap.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    }
    const want = e.clientX - wrap.getBoundingClientRect().left - slot / 2 - drag.grab;
    const lo = slotX(0); const hi = slotX(n - 1);
    // fuera de los extremos la lente se resiste como una banda elástica
    target = want < lo ? lo + (want - lo) * 0.35 : want > hi ? hi + (want - hi) * 0.35 : want;
    run();
  });
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null;
    st = 1;
    lens.classList.remove('drag');
    if (!d.moved) { run(); return; }
    swallow = true;
    const i = nearest(x + v * 0.16); // la inercia empuja hacia la pestaña a la que iba
    target = slotX(i);
    run();
    onPick(i);
  };
  wrap.addEventListener('pointerup', end);
  wrap.addEventListener('pointercancel', end);
  // tras arrastrar, el "click" que sigue no debe activar el botón de abajo
  wrap.addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.stopPropagation();
  }, true);
}
