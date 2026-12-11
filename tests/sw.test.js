// @vitest-environment node
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const ORIGIN = 'https://app.test';
const SW_SRC = readFileSync(resolve(process.cwd(), 'sw.js'), 'utf8');

// Carga sw.js en un contexto aislado con CacheStorage, fetch y eventos simulados.
function boot({ network = async () => new Response('red', { status: 200 }) } = {}) {
  const handlers = {};
  const store = new Map(); // nombre de caché -> Map(href -> Response)
  const precached = [];
  const hrefOf = (r) => new URL(typeof r === 'string' ? r : r.url, `${ORIGIN}/`).href;
  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new Map());
      const m = store.get(name);
      return {
        async addAll(reqs) {
          precached.push(...reqs);
          for (const r of reqs) m.set(hrefOf(r), new Response(`precache ${hrefOf(r)}`));
        },
        async match(req, opts = {}) {
          const want = new URL(hrefOf(req));
          for (const [href, res] of m) {
            const have = new URL(href);
            if (opts.ignoreSearch ? have.origin + have.pathname === want.origin + want.pathname : href === want.href) return res.clone();
          }
        },
        async put(req, res) {
          m.set(hrefOf(req), res);
        },
      };
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name) {
      return store.delete(name);
    },
  };
  class FakeRequest {
    constructor(url, init = {}) {
      this.url = new URL(url, `${ORIGIN}/sw.js`).href;
      this.cache = init.cache;
    }
  }
  const clients = [{ postMessage: vi.fn() }, { postMessage: vi.fn() }];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => clients) },
  };
  const fetchSpy = vi.fn((req) => network(req));
  vm.runInContext(SW_SRC, vm.createContext({ self, caches, fetch: fetchSpy, Response, Request: FakeRequest, URL, Promise, console }));

  const fire = async (type, extra = {}) => {
    const waits = [];
    const event = { waitUntil: (p) => waits.push(p), respondWith: (p) => (event.response = p), ...extra };
    handlers[type]?.(event);
    await Promise.all(waits);
    return event;
  };
  const request = (url, over = {}) => ({ url, method: 'GET', mode: 'cors', ...over });
  const doFetch = async (url, over) => {
    const ev = await fire('fetch', { request: request(url, over) });
    return { ev, res: ev.response ? await ev.response : undefined };
  };
  return { store, precached, caches, self, fetchSpy, fire, doFetch, clients };
}

const cached = (b, url) => b.store.get('mambo-finanzas-v6')?.get(url);

describe('instalación y activación', () => {
  it('precachea todo el shell: index, css, manifest, iconos y TODOS los js/*.js', async () => {
    const b = boot();
    await b.fire('install');
    const keys = [...b.store.get('mambo-finanzas-v6').keys()].map((k) => k.replace(`${ORIGIN}/`, ''));
    const jsFiles = readdirSync(resolve(process.cwd(), 'js')).filter((f) => f.endsWith('.js'));
    expect(jsFiles.length).toBeGreaterThan(10);
    for (const f of jsFiles) expect(keys, `falta js/${f}`).toContain(`js/${f}`);
    for (const f of ['', 'index.html', 'manifest.json', 'css/styles.css', 'icons/icon-192.png', 'icons/icon-512.png']) {
      expect(keys).toContain(f);
    }
    expect(b.self.skipWaiting).toHaveBeenCalled();
  });

  it('el precache ignora la caché HTTP del navegador (cache: reload)', async () => {
    const b = boot();
    await b.fire('install');
    expect(b.precached.length).toBeGreaterThan(10);
    expect(b.precached.every((r) => r.cache === 'reload')).toBe(true);
  });

  it('al activar borra solo cachés viejas de esta app y toma el control', async () => {
    const b = boot();
    await b.caches.open('mambo-finanzas-v0');
    await b.caches.open('mambo-finanzas-v6');
    await b.caches.open('otra-app-v1');
    await b.fire('activate');
    expect(await b.caches.keys()).toEqual(['mambo-finanzas-v6', 'otra-app-v1']);
    expect(b.self.clients.claim).toHaveBeenCalled();
  });
});

describe('qué NO intercepta', () => {
  it.each([
    ['https://abc.supabase.co/rest/v1/transactions?select=*'],
    ['https://abc.supabase.co/auth/v1/token?grant_type=pkce'],
    ['https://abc.supabase.co/storage/v1/object/sign/receipts/u1/x.jpg?token=SECRETO'],
    ['https://otro-sitio.example/script.js'],
  ])('%s', async (url) => {
    const b = boot();
    const { ev } = await b.doFetch(url);
    expect(ev.response).toBeUndefined();
    expect(b.fetchSpy).not.toHaveBeenCalled();
    expect(b.store.size).toBe(0);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('peticiones %s', async (method) => {
    const b = boot();
    const { ev } = await b.doFetch(`${ORIGIN}/index.html`, { method });
    expect(ev.response).toBeUndefined();
  });
});

describe('stale-while-revalidate', () => {
  it('sirve lo cacheado al instante y lo actualiza en segundo plano', async () => {
    const b = boot({ network: async () => new Response('nuevo') });
    await b.fire('install');
    const { res } = await b.doFetch(`${ORIGIN}/js/app.js`);
    expect(await res.text()).toBe(`precache ${ORIGIN}/js/app.js`); // lo viejo, al instante
    expect(b.fetchSpy).toHaveBeenCalledTimes(1); // y revalida
    expect(await cached(b, `${ORIGIN}/js/app.js`).text()).toBe('nuevo');
  });

  it('si no está en caché va a la red y lo guarda para la próxima', async () => {
    const b = boot({ network: async () => new Response('fresco') });
    const { res } = await b.doFetch(`${ORIGIN}/js/extra.js`);
    expect(await res.text()).toBe('fresco');
    expect(await cached(b, `${ORIGIN}/js/extra.js`).text()).toBe('fresco');
  });

  it('sin red y sin caché responde 503', async () => {
    const b = boot({ network: async () => Promise.reject(new TypeError('Failed to fetch')) });
    const { res } = await b.doFetch(`${ORIGIN}/js/extra.js`);
    expect(res.status).toBe(503);
  });

  it('sin red con caché responde desde la caché', async () => {
    const b = boot({ network: async () => Promise.reject(new TypeError('Failed to fetch')) });
    await b.fire('install');
    const { res } = await b.doFetch(`${ORIGIN}/css/styles.css`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('precache');
  });

  it('no guarda respuestas de error (404/500)', async () => {
    const b = boot({ network: async () => new Response('nope', { status: 404 }) });
    const { res } = await b.doFetch(`${ORIGIN}/js/falta.js`);
    expect(res.status).toBe(404);
    expect(cached(b, `${ORIGIN}/js/falta.js`)).toBeUndefined();
  });

  it('una navegación con ?code= (retorno del enlace mágico) sin red abre la app cacheada', async () => {
    const b = boot({ network: async () => Promise.reject(new TypeError('offline')) });
    await b.fire('install');
    const { res } = await b.doFetch(`${ORIGIN}/?code=abc123`, { mode: 'navigate' });
    expect(res.status).toBe(200);
  });

  it.each([
    ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'],
    ['https://fonts.googleapis.com/css2?family=Montserrat'],
    ['https://fonts.gstatic.com/s/montserrat/v1/x.woff2'],
  ])('cachea %s para uso sin conexión', async (url) => {
    const b = boot({ network: async () => new Response('lib') });
    await b.doFetch(url);
    expect(cached(b, url)).toBeDefined();
    const off = boot({ network: async () => Promise.reject(new TypeError('offline')) });
    await off.caches.open('mambo-finanzas-v6').then((c) => c.put(url, new Response('lib')));
    const { res } = await off.doFetch(url);
    expect(await res.text()).toBe('lib');
  });
});

describe('background sync', () => {
  it('con la etiqueta sync-transactions avisa a las páginas abiertas', async () => {
    const b = boot();
    await b.fire('sync', { tag: 'sync-transactions' });
    for (const c of b.clients) expect(c.postMessage).toHaveBeenCalledWith({ type: 'SYNC' });
    expect(b.self.clients.matchAll).toHaveBeenCalledWith({ includeUncontrolled: true, type: 'window' });
  });

  it('ignora otras etiquetas', async () => {
    const b = boot();
    await b.fire('sync', { tag: 'otra' });
    for (const c of b.clients) expect(c.postMessage).not.toHaveBeenCalled();
  });
});
