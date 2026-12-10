import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Carga el <body> real de index.html (sin scripts) para probar la interfaz contra los ids verdaderos.
export function loadIndex() {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)[1].replace(/<script[\s\S]*?<\/script>/g, '');
  document.body.innerHTML = body;
}
