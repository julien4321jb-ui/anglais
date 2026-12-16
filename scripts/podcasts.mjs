// Récupère les derniers épisodes de chaque flux de podcasts.json (titre, date, durée, lien audio)
// et écrit data/podcasts.json. Aucune transcription ici : elle est faite sur le téléphone, pour soi.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? decode(m[1]).trim() : ''; };
const text = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
export function seconds(d) {
  if (!d) return 0;
  if (/^\d+$/.test(d)) return +d;
  return d.split(':').map(Number).reduce((t, x) => t * 60 + x, 0);
}

export function parseFeed(xml, keep = 12) {
  return xml.split(/<item[\s>]/i).slice(1).map(it => {
    const enc = it.match(/<enclosure[^>]*url="([^"]+)"/i);
    if (!enc) return null;
    if (/<itunes:block>\s*yes/i.test(it)) return null;
    // L'app est en https : l'audio doit l'être aussi (sinon le navigateur le bloque).
    const audio = decode(enc[1]).replace(/^http:\/\//, 'https://').replace('/proto/http/', '/proto/https/');
    const date = new Date(tag(it, 'pubDate'));
    return { id: createHash('sha1').update(tag(it, 'guid') || audio).digest('hex').slice(0, 12), title: text(tag(it, 'title')),
      date: isNaN(date) ? '' : date.toISOString().slice(0, 10), dur: seconds(tag(it, 'itunes:duration')), audio,
      desc: text(tag(it, 'description') || tag(it, 'itunes:summary')).slice(0, 400) };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date)).slice(0, keep);
}

async function main() {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'podcasts.json'), 'utf8'));
  const outFile = join(ROOT, 'data', 'podcasts.json');
  const old = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : { feeds: [] };
  const feeds = [];
  for (const f of cfg.feeds) {
    try {
      const r = await fetch(f.url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'anglais-podcasts/1.0' } });
      if (!r.ok) throw new Error(r.status);
      const episodes = parseFeed(await r.text(), cfg.keep || 12);
      if (!episodes.length) throw new Error('aucun épisode');
      feeds.push({ id: f.id, name: f.name, level: f.level, note: f.note || '', episodes });
      console.log(`${f.id} : ${episodes.length} épisodes (dernier ${episodes[0].date})`);
    } catch (e) {
      const prev = old.feeds.find(x => x.id === f.id);
      console.warn(`${f.id} : échec (${e.message})${prev ? ', ancienne liste gardée' : ''}`);
      if (prev) feeds.push({ ...prev, name: f.name, level: f.level, note: f.note || '' });
    }
  }
  const json = JSON.stringify({ feeds }, null, 1) + '\n';
  if (!existsSync(outFile) || readFileSync(outFile, 'utf8') !== json) { writeFileSync(outFile, json); console.log('data/podcasts.json mis à jour.'); }
  else console.log('Aucun changement.');
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
