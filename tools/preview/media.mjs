// Downloads the photos and files the recorded preview data points at (on the local demo server)
// into web/preview-media/, and rewrites the recorded URLs to /preview-media/... so the static
// preview shows them.   WEB_URL=http://localhost:4301 node tools/preview/media.mjs
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.WEB_URL ?? 'http://localhost:4301').replace(/\/$/, '');
const FIX = new URL('../../web/src/preview/fixtures/', import.meta.url);
const MEDIA = new URL('../../web/preview-media/', import.meta.url);
const URL_RE = /https?:\/\/(?:localhost|127\.0\.0\.1):\d+\/api\/files\/([^"?\s]+)(\?[^"\s]*)?/g;

let downloaded = 0, failed = 0;
const seen = new Map();
for (const f of readdirSync(FIX).filter((x) => x.endsWith('.json') && x !== 'links.json')) {
  const file = new URL(f, FIX);
  let text = readFileSync(file, 'utf8');
  const urls = [...new Set([...text.matchAll(URL_RE)].map((m) => m[0]))];
  for (const u of urls) {
    const rel = u.replace(URL_RE, '$1').replace(/[^A-Za-z0-9._/-]/g, '_');
    if (!seen.has(u)) {
      const dest = new URL(rel, MEDIA);
      if (!existsSync(dest)) {
        const r = await fetch(u.replace(/^https?:\/\/[^/]+/, BASE)).catch(() => null);
        if (r?.ok) {
          mkdirSync(dirname(fileURLToPath(dest)), { recursive: true });
          writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
          downloaded++;
        } else failed++;
      }
      seen.set(u, `/preview-media/${rel}`);
    }
    text = text.split(u).join(seen.get(u));
  }
  // Staff e-mails match the preview's sign-in accounts.
  text = text.replaceAll('son@demo.recrm.test', 'family@demo.stateown.com').replaceAll('@demo.recrm.test', '@demo.stateown.com');
  writeFileSync(file, text);
}
console.log(`media: ${seen.size} urls, ${downloaded} downloaded, ${failed} failed`);
