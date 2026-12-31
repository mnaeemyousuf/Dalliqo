// Builds a static release preview of the web app (runs on recorded sample data, no server).
//   node tools/preview/build.mjs 1        -> web/dist-preview (upload its contents to the preview site)
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const release = process.argv[2] ?? '1';
const outDir = 'dist-preview';
const r = spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], {
  cwd: new URL('../../web/', import.meta.url),
  env: { ...process.env, VITE_PREVIEW_RELEASE: release },
  stdio: 'inherit',
  shell: true,
});
if (r.status !== 0) process.exit(r.status ?? 1);

const out = (f) => new URL(`../../web/${outDir}/${f}`, import.meta.url);
// Apache (Hostinger): every app path serves index.html; previews stay out of search engines.
writeFileSync(out('.htaccess'), `Options -Indexes
<IfModule mod_headers.c>
  Header set X-Robots-Tag "noindex, nofollow"
  <FilesMatch "\\.(js|css|woff2?|png|jpe?g|webp|svg|ico)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "index\\.html$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>
`);
// Photos the sample data points at (downloaded by media.mjs); the preview app loads them from here too.
const media = new URL('../../web/preview-media/', import.meta.url);
if (existsSync(media)) cpSync(media, out('preview-media'), { recursive: true });
writeFileSync(out('robots.txt'), 'User-agent: *\nDisallow: /\n');
// Source maps are not needed on the preview site.
for (const f of readdirSync(out('assets'))) if (f.endsWith('.map')) rmSync(out(`assets/${f}`));
console.log(`release ${release} preview built in web/${outDir}`);
