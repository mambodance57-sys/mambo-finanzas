import { getScope, setScope, setAcademia, getAcademia, visibleScopes } from '../js/prefs.js';

beforeEach(() => localStorage.clear());

describe('ocultar Academia', () => {
  it('por defecto ambos libros están visibles', () => {
    expect(getAcademia()).toBe(true);
    expect(visibleScopes()).toEqual(['Personal', 'Academia']);
  });

  it('al ocultarla, el libro activo vuelve a Personal y no se puede elegir Academia', () => {
    setScope('Academia');
    expect(getScope()).toBe('Academia');
    setAcademia(false);
    expect(getScope()).toBe('Personal');
    setScope('Academia');
    expect(getScope()).toBe('Personal');
    expect(visibleScopes()).toEqual(['Personal']);
  });

  it('al volver a mostrarla recupera el libro elegido', () => {
    setScope('Academia');
    setAcademia(false);
    setAcademia(true);
    expect(getScope()).toBe('Academia');
  });
});
