// Liste les fichiers de contenu (data/index.json) avec leur empreinte : l'app ne retélécharge que ce qui a changé.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const walk = d => readdirSync(d).sort().flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function buildIndex() {
  const files = walk(DATA).filter(p => p.endsWith('.json') && !p.endsWith('index.json'))
    .map(p => ({ f: relative(DATA, p).replace(/\\/g, '/'), h: createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 10) }));
  const rev = createHash('sha256').update(files.map(x => x.f + x.h).join()).digest('hex').slice(0, 10);
  writeFileSync(join(DATA, 'index.json'), JSON.stringify({ rev, files }, null, 1) + '\n');
  return { rev, n: files.length };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = buildIndex(); console.log(`data/index.json : ${r.n} fichiers (rev ${r.rev}).`);
}
