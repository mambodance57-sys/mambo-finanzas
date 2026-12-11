import { getBudgets, setBudget, deleteBudget } from '../js/budgets.js';

describe('presupuestos por categoría', () => {
  it('guarda el límite redondeado a centavos por categoría', async () => {
    await setBudget('cat-1', 500.456);
    await setBudget('cat-2', '120');
    const b = await getBudgets();
    expect(b.get('cat-1')).toBe(500.46);
    expect(b.get('cat-2')).toBe(120);
  });

  it('reemplaza el límite de una categoría existente', async () => {
    await setBudget('cat-1', 500);
    await setBudget('cat-1', 750);
    expect((await getBudgets()).get('cat-1')).toBe(750);
  });

  it.each([[0], [-5], ['abc'], [''], [NaN]])('rechaza el monto %s', async (amount) => {
    await expect(setBudget('cat-1', amount)).rejects.toThrow('Límite inválido');
    expect((await getBudgets()).size).toBe(0);
  });

  it('quita el límite de una categoría', async () => {
    await setBudget('cat-1', 500);
    await deleteBudget('cat-1');
    expect((await getBudgets()).has('cat-1')).toBe(false);
  });
});
