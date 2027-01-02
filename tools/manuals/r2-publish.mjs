// Copies the Release 2 manuals into the built preview (web/dist-preview/manuals) with a small
// download page, so they are served at https://demo.stateown.com/manuals/.
//   node tools/manuals/r2-publish.mjs   (after tools/preview/build.mjs 2 and r2-build.mjs)
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUALS } from './r2-content.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '../../docs/user-manuals/release-2');
const OUT = join(here, '../../web/dist-preview/manuals');
mkdirSync(OUT, { recursive: true });
const rows = MANUALS.map((m) => {
  copyFileSync(join(SRC, m.file), join(OUT, m.file));
  const mb = (statSync(join(SRC, m.file)).size / 1048576).toFixed(1);
  return `<a class="row" href="${m.file}" target="_blank" rel="noopener"><span><b>${m.title}</b><small>${m.who}</small></span><em>PDF · ${mb} MB</em></a>`;
}).join('\n');
writeFileSync(join(OUT, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stateown Release 2 — User manuals</title><meta name="robots" content="noindex">
<style>body{margin:0;font-family:'Segoe UI',system-ui,Arial,sans-serif;background:#f8fafc;color:#0f172a}
header{background:linear-gradient(120deg,#020617,#1e3a8a);color:#fff;padding:40px 20px}
.wrap{max-width:860px;margin:0 auto}h1{margin:.2em 0;font-size:30px}p{color:#cbd5e1;margin:0}
main .wrap{padding:24px 20px}.row{display:flex;gap:12px;justify-content:space-between;align-items:center;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 18px;margin:10px 0;text-decoration:none;color:#0f172a;box-shadow:0 1px 2px rgba(15,23,42,.05)}
.row:hover{border-color:#3b82f6}.row small{display:block;color:#64748b;margin-top:3px}.row em{font-style:normal;color:#1d4ed8;font-weight:700;white-space:nowrap;font-size:13px}
.k{display:inline-block;background:#fff;color:#0f172a;border-radius:99px;padding:3px 10px;font-size:12px;font-weight:700}footer{color:#64748b;font-size:13px;padding:10px 20px 40px}</style></head>
<body><header><div class="wrap"><span class="k">Release 2 · Client handover</span><h1>Stateown user manuals</h1><p>One manual per user, with screenshots: what each screen is for and what you can do on it.</p></div></header>
<main><div class="wrap">${rows}</div></main><footer><div class="wrap">Preview: <a href="/">demo.stateown.com</a> · password for every demo account: Demo@2026</div></footer></body></html>`);
console.log(`manuals: ${MANUALS.length} PDFs → web/dist-preview/manuals`);
