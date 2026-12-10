import { fitWithin, compressImage, capturePhoto, uploadReceipt, getReceiptUrl } from '../js/photos.js';

const h = vi.hoisted(() => ({ user: { id: 'u1' }, storage: null }));
vi.mock('../js/supabase.js', () => ({
  getUser: async () => h.user,
  getSupabase: async () => ({ storage: { from: (bucket) => h.storage(bucket) } }),
}));

describe('fitWithin', () => {
  it('no agranda imágenes pequeñas', () => {
    expect(fitWithin(600, 400, 800)).toEqual({ width: 600, height: 400 });
    expect(fitWithin(800, 800, 800)).toEqual({ width: 800, height: 800 });
  });
  it('reduce manteniendo la proporción (lado mayor = max)', () => {
    expect(fitWithin(1600, 1200, 800)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(400, 1600, 800)).toEqual({ width: 200, height: 800 });
    expect(fitWithin(4000, 3001, 800)).toEqual({ width: 800, height: 600 });
  });
});

describe('compressImage', () => {
  it('redimensiona a 800px máx y exporta JPEG calidad 0.7', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 1600, height: 1200, close })));
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage });
    let canvas;
    const toBlob = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation(function (cb, type, q) {
        canvas = this;
        cb(new Blob(['x'], { type }));
      });

    const file = new File(['abc'], 'foto.png', { type: 'image/png' });
    const out = await compressImage(file);

    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.7);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 800, 600);
    expect(out.type).toBe('image/jpeg');
    expect(close).toHaveBeenCalled();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('falla con un mensaje claro si el navegador no puede codificar', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close() {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(null));
    await expect(compressImage(new File(['a'], 'a.png'))).rejects.toThrow(/imagen/i);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
});

describe('capturePhoto', () => {
  const stubClick = (fn) => vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(fn);
  afterEach(() => vi.restoreAllMocks());

  it('abre la cámara trasera y devuelve el archivo elegido', async () => {
    const file = new File(['a'], 'f.jpg', { type: 'image/jpeg' });
    let input;
    stubClick(function () {
      input = this;
      Object.defineProperty(this, 'files', { value: [file] });
      this.dispatchEvent(new Event('change'));
    });
    expect(await capturePhoto()).toBe(file);
    expect(input.type).toBe('file');
    expect(input.accept).toBe('image/*');
    expect(input.getAttribute('capture')).toBe('environment');
  });

  it('devuelve null si el usuario cancela', async () => {
    stubClick(function () {
      this.dispatchEvent(new Event('cancel'));
    });
    expect(await capturePhoto()).toBeNull();
  });
});

describe('uploadReceipt / getReceiptUrl', () => {
  it('sube a receipts/{user_id}/{txId}.jpg con upsert y devuelve la ruta', async () => {
    const upload = vi.fn(async () => ({ error: null }));
    const bucketSeen = [];
    h.storage = (b) => (bucketSeen.push(b), { upload });
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    const path = await uploadReceipt(blob, 'tx-9');
    expect(path).toBe('u1/tx-9.jpg');
    expect(bucketSeen).toEqual(['receipts']);
    expect(upload).toHaveBeenCalledWith('u1/tx-9.jpg', blob, { upsert: true, contentType: 'image/jpeg' });
  });

  it('lanza si Storage devuelve error', async () => {
    h.storage = () => ({ upload: async () => ({ error: new Error('Payload too large') }) });
    await expect(uploadReceipt(new Blob(['x']), 't')).rejects.toThrow('Payload too large');
  });

  it('lanza si no hay sesión', async () => {
    h.user = null;
    h.storage = () => ({ upload: vi.fn() });
    await expect(uploadReceipt(new Blob(['x']), 't')).rejects.toThrow(/sesión/i);
    h.user = { id: 'u1' };
  });

  it('getReceiptUrl pide una URL firmada de 1 hora', async () => {
    const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: 'https://x/firmada' }, error: null }));
    h.storage = () => ({ createSignedUrl });
    expect(await getReceiptUrl('u1/tx-9.jpg')).toBe('https://x/firmada');
    expect(createSignedUrl).toHaveBeenCalledWith('u1/tx-9.jpg', 3600);
  });

  it('getReceiptUrl lanza si falla', async () => {
    h.storage = () => ({ createSignedUrl: async () => ({ data: null, error: new Error('Object not found') }) });
    await expect(getReceiptUrl('x')).rejects.toThrow('Object not found');
  });
});
