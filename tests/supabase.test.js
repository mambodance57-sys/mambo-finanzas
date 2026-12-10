import { getSupabase, signIn, signOut, getUser, _setClient } from '../js/supabase.js';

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

  it('signIn pide el enlace mágico con redirección al origen', async () => {
    const c = fakeClient();
    _setClient(c);
    await signIn('jonatan@example.com');
    expect(c.auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'jonatan@example.com',
      options: { emailRedirectTo: location.origin },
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
