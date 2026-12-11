import { getSupabase, signIn, signOut, verifyCode, getUser, _setClient } from '../js/supabase.js';

function fakeClient({ session = null, otpError = null } = {}) {
  return {
    auth: {
      signInWithOtp: vi.fn(async () => ({ error: otpError })),
      signOut: vi.fn(async () => ({ error: null })),
      getSession: vi.fn(async () => ({ data: { session } })),
      getUser: vi.fn(async () => {
        throw new Error('getUser pega al servidor: no debe usarse');
      }),
    },
  };
}

describe('supabase', () => {
  it('getSupabase devuelve el cliente ya creado', async () => {
    const c = fakeClient();
    _setClient(c);
    expect(await getSupabase()).toBe(c);
  });

  it('signIn pide el enlace mágico con redirección a la misma ruta de la app', async () => {
    const c = fakeClient();
    _setClient(c);
    await signIn('jonatan@example.com');
    expect(c.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'jonatan@example.com',
      options: { emailRedirectTo: location.origin + location.pathname },
    });
  });

  it('signIn lanza el error de Supabase', async () => {
    _setClient(fakeClient({ otpError: new Error('Email rate limit exceeded') }));
    await expect(signIn('a@b.c')).rejects.toThrow('Email rate limit exceeded');
  });

  it('signOut cierra la sesión', async () => {
    const c = fakeClient();
    _setClient(c);
    await signOut();
    expect(c.auth.signOut).toHaveBeenCalled();
  });

  it('getUser lee la sesión local (sirve sin conexión)', async () => {
    const c = fakeClient({ session: { user: { id: 'u1', email: 'a@b.c' } } });
    _setClient(c);
    expect(await getUser()).toEqual({ id: 'u1', email: 'a@b.c' });
    expect(c.auth.getSession).toHaveBeenCalled();
    expect(c.auth.getUser).not.toHaveBeenCalled();
  });

  it('getUser devuelve null sin sesión', async () => {
    _setClient(fakeClient({ session: null }));
    expect(await getUser()).toBeNull();
  });
});

describe('verifyCode', () => {
  it('valida el código de 6 dígitos del correo con verifyOtp', async () => {
    const verifyOtp = vi.fn(async () => ({ error: null }));
    _setClient({ auth: { verifyOtp } });
    await verifyCode('a@b.com', '123456');
    expect(verifyOtp).toHaveBeenCalledWith({ email: 'a@b.com', token: '123456', type: 'email' });
  });

  it('lanza el error si el código es inválido', async () => {
    _setClient({ auth: { verifyOtp: async () => ({ error: new Error('expired') }) } });
    await expect(verifyCode('a@b.com', '1')).rejects.toThrow('expired');
  });
});
