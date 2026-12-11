// Configuración pública del proyecto (la anon key es pública por diseño; la seguridad la dan las políticas RLS).
// Llave publicable (sb_publishable_…): segura en el navegador. Aquí nunca va una llave secreta del proyecto.
const SUPABASE_URL = 'https://iezemrtstpyroqzaroei.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_5d9cUospvorIb03wlEcUyA_Itgx90B2';
// Si el primer CDN está bloqueado o caído en tu red, se intenta el segundo.
const SUPABASE_JS = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm', 'https://esm.sh/@supabase/supabase-js@2'];

let client;

// La librería se carga por CDN solo cuando hace falta (el service worker la deja en caché para uso sin conexión).
export async function getSupabase() {
  if (!client) {
    for (const url of SUPABASE_JS) {
      try {
        const { createClient } = await import(/* @vite-ignore */ url);
        client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        break;
      } catch {
        // prueba con el siguiente CDN
      }
    }
    if (!client) throw new Error('No se pudo cargar el servicio de acceso. Revisa tu internet e inténtalo de nuevo.');
  }
  return client;
}

export function _setClient(c) {
  client = c; // para pruebas
}

export async function signIn(email) {
  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
}

// Alternativa al enlace: el código de 6 dígitos del correo se escribe dentro de la app (útil en el iPhone instalado).
export async function verifyCode(email, token) {
  const sb = await getSupabase();
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}

export async function signOut() {
  const sb = await getSupabase();
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}

// getSession lee el almacenamiento local: funciona sin conexión (getUser consultaría al servidor).
export async function getUser() {
  const sb = await getSupabase();
  const { data } = await sb.auth.getSession();
  return data.session?.user ?? null;
}
