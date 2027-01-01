// Release 2 manuals, step 2: builds one English PDF per end user from r2-content.mjs and the
// screens captured by r2-capture.mjs.   node tools/manuals/r2-build.mjs [key …]
//   → docs/user-manuals/release-2/*.pdf
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { APK, DEMO, esc, MANUALS, PUBLIC, RELEASE, SCREENS, SECTIONS } from './r2-content.mjs';
import { launch } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const REPO = join(here, '../..');
const OUT = join(REPO, 'docs/user-manuals/release-2');
const SHOTS = join(OUT, 'shots');
const cap = JSON.parse(readFileSync(join(OUT, 'capture.json'), 'utf8'));
const only = process.argv.slice(2);
const DATE = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const svg = (name) => readFileSync(join(REPO, 'branding/svg', name), 'utf8').replace(/<\?xml[^>]*>/, '');
const LOGO = svg('stateown-logo-horizontal.svg');
const FONT_DIR = join(REPO, 'mobile/assets/fonts');
const FONTS = [[400, 'Regular'], [600, 'SemiBold'], [700, 'Bold'], [800, 'ExtraBold']]
  .map(([w, n]) => `@font-face{font-family:'Jakarta';font-weight:${w};src:url('${pathToFileURL(join(FONT_DIR, `PlusJakartaSans-${n}.ttf`)).href}')}`).join('');
const img = (file) => pathToFileURL(join(SHOTS, file)).href;

const CSS = `${FONTS}
@page{size:A4;margin:20mm 16mm 18mm 16mm}
*{box-sizing:border-box}
html{font-family:'Jakarta','Segoe UI',Arial,sans-serif;font-size:10.2pt;color:#1e293b;line-height:1.5}
body{margin:0}
h1,h2,h3{color:#0B1B4A;margin:0;line-height:1.25}
.cover{height:257mm;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always;border-radius:14px;padding:16mm 14mm;color:#fff;
  background:radial-gradient(circle at 85% 10%,rgba(250,204,21,.55),transparent 38%),radial-gradient(circle at 10% 90%,rgba(16,185,129,.55),transparent 40%),linear-gradient(135deg,#0B1B4A,#1D4ED8 55%,#0EA5E9)}
.cover .logo svg{height:34px;width:auto}
.cover .logo{background:#fff;border-radius:12px;padding:10px 14px;display:inline-block}
.cover h1{color:#fff;font-size:30pt;font-weight:800;margin-top:10mm}
.cover .rel{display:inline-block;background:#FACC15;color:#0B1B4A;font-weight:800;border-radius:999px;padding:4px 12px;font-size:10pt}
.cover p{color:rgba(255,255,255,.9);max-width:150mm}
.cover .meta{font-size:9pt;color:rgba(255,255,255,.8)}
h2.ch{font-size:17pt;font-weight:800;margin:0 0 4mm;padding-bottom:2mm;border-bottom:3px solid;border-image:linear-gradient(90deg,#1D4ED8,#10B981,#FACC15) 1;page-break-before:always}
h3{font-size:12.5pt;font-weight:800;margin:6mm 0 1.5mm}
.screen{page-break-inside:avoid;margin-bottom:6mm}
.screen img{width:100%;border:1px solid #cbd5e1;border-radius:8px;margin:2mm 0;box-shadow:0 2px 8px rgba(15,23,42,.08)}
.screen img.phone{width:62mm;display:block;margin:2mm auto}
.purpose{color:#334155}
ul{margin:1mm 0 2mm;padding-left:5mm}
li{margin:.6mm 0}
.chips{font-size:8.6pt;color:#475569;margin-top:1mm}
.chip{display:inline-block;border:1px solid #cbd5e1;border-radius:999px;padding:0 7px;margin:0 3px 3px 0;background:#f8fafc}
.note{border-left:4px solid #FACC15;background:#FEFCE8;padding:3mm 4mm;border-radius:6px;margin:3mm 0}
.tip{border-left:4px solid #10B981;background:#ECFDF5;padding:3mm 4mm;border-radius:6px;margin:3mm 0}
table{border-collapse:collapse;width:100%;margin:2mm 0 4mm;font-size:9.6pt}
th,td{border:1px solid #cbd5e1;padding:2mm 3mm;text-align:left;vertical-align:top}
th{background:#EFF6FF;color:#0B1B4A}
.toc a{color:#1e293b;text-decoration:none}
.toc li{margin:1mm 0}
.two{display:flex;gap:6mm;align-items:flex-start}.two>*{flex:1}
.menu img{width:58mm;border-radius:8px;border:1px solid #cbd5e1}
code{background:#f1f5f9;border-radius:4px;padding:0 4px;font-size:9pt}
`;

function screenBlock(key, s, c) {
  const info = SCREENS[key] ?? { title: c?.title || c?.label || key, purpose: c?.subtitle || '', can: [] };
  const title = info.title;
  const buttons = (c?.buttons ?? []).filter((b) => !/^(Close|Cancel|×|Back|Menu)$/i.test(b) && !(c?.tabs ?? []).includes(b));
  return `<div class="screen"><h3 id="${esc(key)}">${esc(title)}</h3>
    <p class="purpose">${esc(info.purpose)}</p>
    ${c?.shot ? `<img src="${img(c.shot)}" alt="">` : ''}
    ${info.can?.length ? `<b>What you can do here</b><ul>${info.can.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${c?.tabs?.length ? `<div class="chips"><b>Tabs on this screen:</b> ${c.tabs.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    ${buttons.length ? `<div class="chips"><b>Buttons you have on this screen:</b> ${buttons.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
  </div>`;
}

function personaManual(m) {
  const c = cap[m.key];
  if (!c) throw new Error(`No capture for ${m.key}`);
  const sc = c.screens;
  const chapters = [];
  chapters.push(['About this manual', `
    <p>This manual is for <b>${esc(m.who)}</b></p><p>${esc(m.summary)}</p>
    <h3>Your main duties</h3><ul>${m.duties.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>
    <h3>What your access allows</h3><table><tr><th>Area</th><th>Your access</th></tr>${m.access.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
    <div class="note">Stateown hides what your access does not allow: menu items, screens and buttons you do not see are outside your role. If you need more, ask the business owner.</div>`]);
  chapters.push(['Signing in and getting around', `
    <h3>Sign in</h3>
    <p>Open <b>${esc(DEMO)}</b> (Release 2 preview) in a browser, or install the Android app (see “Mobile app”). In the preview every account uses the password <code>Demo@2026</code>; your demo account is <code>${esc(m.user)}</code>. On the preview sign-in page you can also tap your persona to sign in directly.</p>
    ${sc['/'] ? '' : ''}<img style="width:100%;border:1px solid #cbd5e1;border-radius:8px" src="${img(`${m.key}--login.jpg`)}" alt="">
    <div class="two menu"><div><h3>The side menu</h3><p>The menu on the left lists every screen your role can open, in sections. On a phone or small window, open it with the ☰ button. The «« button makes it narrow.</p>
      <h3>The top bar</h3><ul><li><b>Search</b> (Ctrl K) finds clients, properties, deals and screens</li><li><b>Branch</b> selector (when your business has branches)</li><li><b>Create</b> adds a record from anywhere</li><li>Language (English / اردو), light/dark theme, notifications and your profile</li></ul>
      <div class="tip">Release 2 is a preview with sample data: nothing you change is saved permanently yet. Saving arrives with Release 3.</div></div>
      <div><img src="${img(`${m.key}--menu.jpg`)}" alt=""></div></div>`]);
  for (const [section, keys] of SECTIONS) {
    const present = keys.filter((k) => sc[k]);
    if (!present.length) continue;
    chapters.push([section, present.map((k) => screenBlock(k, SCREENS[k], sc[k])).join('')]);
  }
  chapters.push(['Mobile app', `
    <p>The Stateown Android app has the same screens and permissions as the web. Install the Release 2 preview APK from:</p><p><b>${esc(APK)}</b></p>
    <ul><li>Open the link on your Android phone and allow installing from your browser when asked</li><li>Sign in with the same e-mail and password</li><li>Your menu (“More” tab) shows the same sections as the web, including the Enterprise suite and the builder ↔ agent network</li></ul>`]);
  chapters.push(['Help and support', `<ul><li>Questions about your access: ask your business owner or office manager</li><li>Product help: support@stateown.com</li><li>Website: stateown.com</li></ul>`]);
  return chapters;
}

function publicManual(m) {
  const sc = cap.public.screens;
  const chapters = [['About this manual', `<p>This manual is for <b>${esc(m.who)}</b></p><p>${esc(m.summary)}</p>
    <div class="note">You do not need a Stateown staff account. Marketplace and websites are open to everyone; portals open from the private link the business sends you.</div>`]];
  for (const [section, rows] of PUBLIC[m.key]) {
    chapters.push([section, rows.filter(([k]) => sc[k]).map(([k, title, purpose, can]) => `<div class="screen"><h3>${esc(title)}</h3><p class="purpose">${esc(purpose)}</p>
      <img class="${k.endsWith('phone') ? 'phone' : ''}" src="${img(sc[k].shot)}" alt=""><b>What you can do here</b><ul>${can.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')]);
  }
  chapters.push(['Help and support', `<ul><li>Questions about a property or your purchase: contact the agency or builder shown on the page</li><li>Problems with a link: ask the business to send a new one</li><li>Website: stateown.com</li></ul>`]);
  return chapters;
}

const browser = await launch();
const page = await browser.newPage();
for (const m of MANUALS.filter((x) => !only.length || only.includes(x.key))) {
  const chapters = m.public ? publicManual(m) : personaManual(m);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
    <section class="cover"><div><div class="logo">${LOGO}</div><div style="margin-top:14mm"><span class="rel">${RELEASE} · Client handover</span></div>
      <h1>${esc(m.title)}</h1><p>${esc(m.summary)}</p></div>
      <div class="meta">Stateown — Every Property. Every Lead. One Platform.<br>${esc(RELEASE)} preview · ${esc(DATE)} · ${esc(DEMO)}</div></section>
    <h2 class="ch" style="page-break-before:avoid">Contents</h2><ol class="toc">${chapters.map(([t], i) => `<li><a href="#c${i}">${esc(t)}</a></li>`).join('')}</ol>
    ${chapters.map(([t, body], i) => `<h2 class="ch" id="c${i}">${i + 1}. ${esc(t)}</h2>${body}`).join('')}
  </body></html>`;
  const tmp = join(OUT, `.${m.key}.html`);
  writeFileSync(tmp, html);
  await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: join(OUT, m.file), format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: `<div style="font-size:7pt;color:#64748b;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>Stateown · ${esc(m.title)}</span><span>${esc(RELEASE)}</span></div>`,
    footerTemplate: '<div style="font-size:7pt;color:#64748b;width:100%;text-align:center">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    margin: { top: '20mm', bottom: '18mm', left: '16mm', right: '16mm' },
  });
  console.log(`${m.file}`);
}
await browser.close();
