// Configuración pública del proyecto (la anon key es pública por diseño; la seguridad la dan las políticas RLS).
// Pendiente: reemplazar con los datos reales del proyecto de Supabase.
const SUPABASE_URL = 'https://REPLACE_WITH_PROJECT_REF.supabase.co';
const SUPABASE_ANON_KEY = 'REPLACE_WITH_ANON_KEY';
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

let client;

// La librería se carga por CDN solo cuando hace falta (el service worker la deja en caché para uso sin conexión).
export async function getSupabase() {
  if (!client) {
    const { createClient } = await import(/* @vite-ignore */ SUPABASE_JS);
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return client;
}

export function _setClient(c) {
  client = c; // para pruebas
}

export async function signIn(email) {
  const sb = await getSupabase();
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } });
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
