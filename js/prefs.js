// Preferencias de este dispositivo: libro activo (Personal o Academia), tema y umbral de alerta.
// No importa otros módulos de la app, así cualquiera puede usarlo sin ciclos.
const SCOPE_KEY = 'mf.wallet';
const THEME_KEY = 'mf.theme';
const ALERT_KEY = 'mf.alert';
const ACADEMIA_KEY = 'mf.academia';

export const SCOPES = ['Personal', 'Academia'];
export const ALERT_LEVELS = [0.5, 0.6, 0.75, 0.9];

const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null; // Safari en modo privado puede negar el acceso
  }
};

export const getAcademia = () => read(ACADEMIA_KEY) !== 'off';

export const visibleScopes = () => (getAcademia() ? SCOPES : ['Personal']);

export const getScope = () => (visibleScopes().includes(read(SCOPE_KEY)) ? read(SCOPE_KEY) : 'Personal');

// Cambia el libro activo y avisa a las pantallas. No hace nada si ya era ese.
export function setScope(name) {
  if (!visibleScopes().includes(name) || name === getScope()) return;
  localStorage.setItem(SCOPE_KEY, name);
  document.dispatchEvent(new CustomEvent('scopechange', { detail: { scope: name } }));
}

export function setAcademia(on) {
  localStorage.setItem(ACADEMIA_KEY, on ? 'on' : 'off');
  document.dispatchEvent(new CustomEvent('scopechange', { detail: { scope: getScope() } }));
}

export function getTheme() {
  const saved = read(THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return 'light'; // el diseño aprobado es claro; el usuario puede cambiarlo en Ajustes
}

export function applyTheme(theme = getTheme()) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f3f5fa' : '#0b0f17');
}

export function setTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') return;
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
}

export function getAlert() {
  const v = Number(read(ALERT_KEY));
  return ALERT_LEVELS.includes(v) ? v : 0.6;
}

export function setAlert(v) {
  if (ALERT_LEVELS.includes(v)) localStorage.setItem(ALERT_KEY, String(v));
}
