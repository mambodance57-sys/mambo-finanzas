// @vitest-environment node
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const root = process.cwd();
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const jsFiles = readdirSync(resolve(root, 'js')).filter((f) => f.endsWith('.js'));

describe('manifest e iconos', () => {
  const manifest = JSON.parse(read('manifest.json'));

  it('es una PWA instalable en iPhone y Android', () => {
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.lang).toBe('es');
    expect(manifest.background_color).toBe('#0b0f17');
    expect(manifest.theme_color).toBe('#0b0f17');
  });

  it.each([192, 512])('icono de %spx existe, es PNG y tiene ese tamaño', (size) => {
    const icon = manifest.icons.find((i) => i.sizes === `${size}x${size}`);
    expect(icon.type).toBe('image/png');
    const buf = readFileSync(resolve(root, icon.src));
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    expect(buf.readUInt32BE(16)).toBe(size); // ancho en IHDR
    expect(buf.readUInt32BE(20)).toBe(size); // alto
  });
});

describe('index.html', () => {
  const html = read('index.html');
  it('enlaza manifest, estilos, icono de iOS y arranca initApp', () => {
    expect(html).toContain('rel="manifest" href="manifest.json"');
    expect(html).toContain('href="css/styles.css"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toMatch(/<script type="module">[\s\S]*initApp\(\)/);
    expect(html).toContain('viewport-fit=cover');
  });
  it('trae las 4 pantallas, la hoja de registro y 5 botones en la barra', () => {
    for (const id of ['screen-home', 'screen-history', 'screen-report', 'screen-settings', 'entry-sheet']) {
      expect(html).toContain(`id="${id}"`);
    }
    const bar = /<nav id="tabbar"[\s\S]*?<\/nav>/.exec(html)[0];
    expect(bar.match(/<button/g)).toHaveLength(5);
  });
});

describe('estilos (errores vistos en el navegador real)', () => {
  it('el botón + gana en especificidad a "#tabbar button" (si no, se ve sin signo)', () => {
    expect(read('css/styles.css')).toMatch(/#tabbar #fab\s*\{/);
  });

  it('el historial no reutiliza la clase .cat de la cuadrícula de la hoja de registro', () => {
    expect(read('js/history.js')).not.toMatch(/class:\s*'cat'/);
  });
});

describe('código', () => {
  it('todos los import relativos apuntan a archivos que existen', () => {
    for (const f of jsFiles) {
      const src = read(`js/${f}`);
      for (const [, spec] of src.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
        expect(existsSync(resolve(root, 'js', dirname(spec), spec.split('/').pop())), `${f} importa ${spec}`).toBe(true);
      }
    }
  });

  it('ningún módulo usa innerHTML ni insertAdjacentHTML (datos del usuario van como texto)', () => {
    for (const f of jsFiles) {
      expect(read(`js/${f}`), f).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    }
  });

  it('no hay secretos: solo la llave publicable de Supabase', () => {
    const all = jsFiles.map((f) => read(`js/${f}`)).join('\n');
    expect(all).toMatch(/sb_publishable_[A-Za-z0-9_-]+/);
    expect(all).not.toMatch(/sb_secret_/);
    expect(all).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/); // JWT
    expect(all).not.toMatch(/service_role/i);
  });
});
