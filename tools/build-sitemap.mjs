// sitemap.xml を作る。静的ページ（このリポジトリ）＋ WordPress の固定ページ・投稿（公開 API）。
// 使い方: node tools/build-sitemap.mjs   → sitemap.xml を書く。push すると本番に出る。
// WordPress から取れなかったとき・件数が少なすぎるときは、書かずに非ゼロで終わる（古い一覧に新しい日付を付けない）。
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://saiteki-net.jp';
const UA = { 'User-Agent': 'Mozilla/5.0 (sitemap-builder)' };

// --- 静的ページ（noindex のものは入れない）
const staticFiles = ['index.html', 'optim.html', 'genchi-busshou.html', 'tsuhan.html', 'seizou.html', 'system.html', 'ectim.html', 'postim.html', 'genchi-report.html',
  ...readdirSync(path.join(ROOT, 'column')).filter(f => f.endsWith('.html')).map(f => 'column/' + f),
  ...readdirSync(ROOT, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(path.join(ROOT, d.name, 'index.html')) && !['column', 'docs', 'figma', 'node_modules'].includes(d.name)).map(d => d.name + '/index.html')];
const urls = [];
for (const f of staticFiles) {
  const html = readFileSync(path.join(ROOT, f), 'utf8');
  if (/<meta\s+name="robots"[^>]*noindex/i.test(html)) { console.log('除外（noindex）:', f); continue; }
  let lastmod = '';
  try { lastmod = execFileSync('git', ['-C', ROOT, 'log', '-1', '--format=%cs', '--', f], { encoding: 'utf8' }).trim(); } catch {}
  const loc = SITE + '/' + f.replace(/(^|\/)index\.html$/, '$1');
  urls.push({ loc, lastmod, pri: f === 'index.html' ? '1.0' : f.startsWith('column/') ? '0.7' : '0.8' });
}

// --- WordPress（固定ページ・投稿）
async function wp(base) {
  const out = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`${SITE}/wp-json/wp/v2/${base}?per_page=100&page=${page}&_fields=link,modified`, { headers: UA });
    if (!r.ok) throw new Error(`WordPress ${base} が HTTP ${r.status}`);
    const d = await r.json(); out.push(...d);
    if (page >= Number(r.headers.get('x-wp-totalpages') || 1)) break;
  }
  return out;
}
// 入れない固定ページ: 送信完了・古いフォーム・静的トップと重なる TOP
const SKIP = new Set(['/', '/dl-thanks/', '/dl-contact/', '/contact-page/', '/contact-page/thanks-page/', '/form-thanks/'].map(p => SITE + p));
const pages = await wp('pages'); const posts = await wp('posts');
if (pages.length < 8 || posts.length < 50) { console.error(`件数が少なすぎる（固定 ${pages.length}・投稿 ${posts.length}）。書かずに終わります`); process.exit(1); }
for (const p of pages) if (!SKIP.has(p.link)) urls.push({ loc: p.link, lastmod: p.modified.slice(0, 10), pri: '0.6' });
for (const p of posts) urls.push({ loc: p.link, lastmod: p.modified.slice(0, 10), pri: '0.5' });

// --- 別の WordPress で動いている物流のページ（開けることを確かめてから入れる）
for (const p of ['/butsuryu-no1/', '/tanpatsu/', '/bpodocument/']) {
  const r = await fetch(SITE + p, { headers: UA });
  const html = r.ok ? await r.text() : '';
  if (r.ok && !/<meta\s+name=['"]robots['"][^>]*noindex/i.test(html)) urls.push({ loc: SITE + p, lastmod: '', pri: '0.6' });
  else console.log('除外:', p, r.status);
}

const seen = new Set(); const list = urls.filter(u => !seen.has(u.loc) && seen.add(u.loc));
const esc = s => s.replace(/&/g, '&amp;');
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  list.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.pri}</priority></url>`).join('\n') + '\n</urlset>\n';
writeFileSync(path.join(ROOT, 'sitemap.xml'), xml);
console.log(`sitemap.xml: ${list.length} 件（静的 ${urls.length - pages.length - posts.length} 前後・固定ページ ${pages.length}・投稿 ${posts.length}）`);
