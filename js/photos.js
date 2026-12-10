const MAX_SIDE = 800;

export function fitWithin(w, h, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

// Reduce a 800px máx y exporta JPEG 0.7 (un recibo queda en ~100 KB).
export async function compressImage(file) {
  const bmp = await createImageBitmap(file);
  try {
    const { width, height } = fitWithin(bmp.width, bmp.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bmp, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7));
    if (!blob) throw new Error('No se pudo comprimir la imagen');
    return blob;
  } finally {
    bmp.close?.();
  }
}

// Abre la cámara trasera (o la galería). Devuelve el archivo, o null si se cancela.
export function capturePhoto() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('capture', 'environment');
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

// El bucket es privado: se guarda y devuelve la RUTA, no una URL pública.
export async function uploadReceipt(blob, txId) {
  const { getSupabase, getUser } = await import('./supabase.js');
  const user = await getUser();
  if (!user) throw new Error('Sin sesión: inicia sesión para subir recibos');
  const path = `${user.id}/${txId}.jpg`;
  const sb = await getSupabase();
  const { error } = await sb.storage.from('receipts').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

// URL firmada válida 1 hora.
export async function getReceiptUrl(path) {
  const { getSupabase } = await import('./supabase.js');
  const sb = await getSupabase();
  const { data, error } = await sb.storage.from('receipts').createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}
