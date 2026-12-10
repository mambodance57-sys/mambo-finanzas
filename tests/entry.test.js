import { parseAmount, initEntry, openEntry, closeEntry } from '../js/entry.js';
import { capturePhoto } from '../js/photos.js';
import { loadIndex } from './dom.js';
import { seedCategories, SEED_CATEGORIES, WALLET_IDS } from '../js/categories.js';
import { dbGetAll } from '../js/db.js';

const h = vi.hoisted(() => ({ photo: null, blob: null }));
vi.mock('../js/photos.js', () => ({
  capturePhoto: vi.fn(async () => h.photo),
  compressImage: async () => h.blob,
}));

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const cats = () => $$('#entry-cats button');
const names = () => cats().map((b) => b.textContent);
const waitCats = (n) => vi.waitFor(() => expect(cats()).toHaveLength(n));

beforeEach(async () => {
  loadIndex();
  await seedCategories();
  initEntry();
  h.photo = null;
  h.blob = null;
});

describe('parseAmount', () => {
  it.each([
    ['25', 25],
    ['25.5', 25.5],
    ['1,000', 1000],
    ['1,000.50', 1000.5],
    ['1,234,567.89', 1234567.89],
    ['12,5', 12.5],
    ['12,50', 12.5],
    ['0.99', 0.99],
    ['.5', 0.5],
    [' 40 ', 40],
  ])('%s → %s', (raw, expected) => {
    expect(parseAmount(raw)).toBe(expected);
  });

  it.each([[''], ['   '], ['abc'], ['1.2.3'], ['1,00,000'], ['12,'], ['-5'], ['Q10'], [null], [undefined]])(
    '%s es inválido',
    (raw) => {
      expect(parseAmount(raw)).toBeNull();
    },
  );
});

describe('hoja de registro', () => {
  it('el botón + abre la hoja: Personal, Gasto y sus 8 categorías', async () => {
    expect($('#entry-sheet').hidden).toBe(true);
    $('#fab').click();
    expect($('#entry-sheet').hidden).toBe(false);
    await waitCats(8);
    expect(names()[0]).toContain('Renta apartamento');
    expect($('#entry-wallets [data-wallet="Personal"]').getAttribute('aria-pressed')).toBe('true');
    expect($('#entry-types [data-type="expense"]').getAttribute('aria-pressed')).toBe('true');
    expect($('#entry-date').value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('cambiar billetera y tipo cambia la cuadrícula', async () => {
    $('#fab').click();
    await waitCats(8);
    $('#entry-wallets [data-wallet="Academia"]').click();
    await waitCats(6);
    $('#entry-types [data-type="income"]').click();
    await waitCats(7);
    expect(names()[0]).toContain('Paquetes mensuales');
  });

  it('recuerda la billetera, pero el tipo vuelve a Gasto', async () => {
    $('#fab').click();
    await waitCats(8);
    $('#entry-wallets [data-wallet="Academia"]').click();
    $('#entry-types [data-type="income"]').click();
    closeEntry();
    expect($('#entry-sheet').hidden).toBe(true);
    expect(localStorage.getItem('mf.wallet')).toBe('Academia');

    openEntry();
    await waitCats(6); // gastos de Academia
    expect($('#entry-wallets [data-wallet="Academia"]').getAttribute('aria-pressed')).toBe('true');
    expect($('#entry-types [data-type="expense"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('guardar sin monto o sin categoría muestra un error y no guarda', async () => {
    $('#fab').click();
    await waitCats(8);
    $('#entry-save').click();
    expect($('#entry-error').textContent).toMatch(/monto/i);
    $('#entry-amount').value = '10';
    $('#entry-save').click();
    expect($('#entry-error').textContent).toMatch(/categor/i);
    $('#entry-amount').value = '0';
    cats()[0].click();
    $('#entry-save').click();
    expect($('#entry-error').textContent).toMatch(/monto/i);
    expect(await dbGetAll('transactions')).toHaveLength(0);
    expect($('#entry-sheet').hidden).toBe(false);
  });

  it('guarda un ingreso de Academia con separador de miles y emite transactionsaved', async () => {
    const saved = vi.fn();
    document.addEventListener('transactionsaved', saved);
    $('#fab').click();
    await waitCats(8);
    $('#entry-wallets [data-wallet="Academia"]').click();
    $('#entry-types [data-type="income"]').click();
    await waitCats(7);
    cats()[0].click();
    expect(cats()[0].getAttribute('aria-pressed')).toBe('true');
    $('#entry-amount').value = '1,000.50';
    $('#entry-desc').value = 'Paquete de Ana';
    $('#entry-date').value = '2026-12-05';
    $('#entry-save').click();

    await vi.waitFor(async () => expect(await dbGetAll('transactions')).toHaveLength(1));
    const [tx] = await dbGetAll('transactions');
    expect(tx).toMatchObject({
      wallet_id: WALLET_IDS.Academia,
      category_id: SEED_CATEGORIES[0].id,
      type: 'income',
      amount: 1000.5,
      description: 'Paquete de Ana',
      date: '2026-12-05',
      is_synced: false,
    });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0][0].detail.id).toBe(tx.id);
    expect($('#entry-sheet').hidden).toBe(true);
    document.removeEventListener('transactionsaved', saved);
  });

  it('una foto se comprime y queda pendiente en la transacción', async () => {
    h.photo = new File(['a'], 'f.jpg');
    h.blob = 'BLOB-COMPRIMIDO';
    $('#fab').click();
    await waitCats(8);
    cats()[3].click();
    $('#entry-amount').value = '45';
    $('#entry-photo').click();
    await vi.waitFor(() => expect($('#entry-photo').textContent).toMatch(/lista/i));
    $('#entry-save').click();
    await vi.waitFor(async () => expect(await dbGetAll('transactions')).toHaveLength(1));
    expect((await dbGetAll('transactions'))[0]._pendingPhoto).toBe('BLOB-COMPRIMIDO');
  });

  it('si se cancela la cámara no hay foto', async () => {
    h.photo = null;
    $('#fab').click();
    await waitCats(8);
    cats()[3].click();
    $('#entry-amount').value = '45';
    $('#entry-photo').click();
    await vi.waitFor(() => expect(capturePhoto).toHaveBeenCalled());
    $('#entry-save').click();
    await vi.waitFor(async () => expect(await dbGetAll('transactions')).toHaveLength(1));
    expect((await dbGetAll('transactions'))[0]).not.toHaveProperty('_pendingPhoto');
  });

  it('al reabrir, los campos vuelven en blanco', async () => {
    $('#fab').click();
    await waitCats(8);
    cats()[0].click();
    $('#entry-amount').value = '99';
    $('#entry-desc').value = 'algo';
    closeEntry();
    openEntry();
    await waitCats(8);
    expect($('#entry-amount').value).toBe('');
    expect($('#entry-desc').value).toBe('');
    expect(cats().every((b) => b.getAttribute('aria-pressed') !== 'true')).toBe(true);
  });

  it('el botón de cerrar y el fondo cierran la hoja', async () => {
    $('#fab').click();
    $('#entry-close').click();
    expect($('#entry-sheet').hidden).toBe(true);
    $('#fab').click();
    $('#entry-sheet .sheet-backdrop').click();
    expect($('#entry-sheet').hidden).toBe(true);
  });
});

describe('teclado en pantalla', () => {
  const tap = (...keys) => keys.forEach((k) => $(`.key[data-key="${k}"]`).click());
  const amount = () => $('#entry-amount').value;

  it('arma el monto con dígitos, un solo punto y máximo 2 decimales', () => {
    openEntry();
    tap('1', '2', '.', '5', '.', '0', '9');
    expect(amount()).toBe('12.50');
  });

  it('el punto al inicio da 0. y el cero inicial no se acumula', () => {
    openEntry();
    tap('.', '5');
    expect(amount()).toBe('0.5');
    $('#entry-amount').value = '';
    tap('0', '7');
    expect(amount()).toBe('7');
  });

  it('borrar quita el último carácter y no falla con el campo vacío', () => {
    openEntry();
    tap('4', '5', 'back');
    expect(amount()).toBe('4');
    tap('back', 'back');
    expect(amount()).toBe('');
  });

  it('limita el largo para no desbordar la pantalla', () => {
    openEntry();
    tap(...'1234567890123'.split(''));
    expect(amount()).toBe('123456789');
  });

  it('el monto del teclado se guarda: 3 toques de teclado + categoría + guardar', async () => {
    openEntry();
    await waitCats(8);
    cats()[3].click();
    tap('1', '2', '5');
    $('#entry-save').click();
    await vi.waitFor(async () => expect(await dbGetAll('transactions')).toHaveLength(1));
    expect((await dbGetAll('transactions'))[0].amount).toBe(125);
  });

  it('los atajos de Inicio abren directo en Ingreso o Gasto', async () => {
    openEntry({ type: 'income' });
    expect($('#entry-types [data-type="income"]').getAttribute('aria-pressed')).toBe('true');
    await waitCats(7); // Personal tiene 7 categorías de ingreso
    closeEntry();
    openEntry();
    expect($('#entry-types [data-type="expense"]').getAttribute('aria-pressed')).toBe('true');
  });
});
