// 導入実績のページ /jisseki/ を作る。WordPress の「お知らせ」（カテゴリ1）の投稿から、受託・導入の実績だけを拾って年ごとに並べる。
// 使い方: node tools/build-jisseki.mjs   → jisseki/index.html を書く。push すると本番に出る。
// WordPress から取れなかったとき・実績が少なすぎるときは、書かずに非ゼロで終わる（古いページを壊さない）。
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://saiteki-net.jp';
const UA = { 'User-Agent': 'Mozilla/5.0 (jisseki-builder)' };
const MIN = 30; // これより少なければ取得の失敗とみなす

const posts = [];
for (let page = 1; ; page++) {
  const r = await fetch(`${SITE}/wp-json/wp/v2/posts?categories=1&per_page=100&page=${page}&_fields=date,link,title`, { headers: UA });
  if (!r.ok) { console.error(`お知らせを読めませんでした（HTTP ${r.status}）。書きません`); process.exit(1); }
  posts.push(...await r.json());
  if (page >= Number(r.headers.get('x-wp-totalpages') || 1)) break;
}

const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// 実績でない投稿（リリース配信・サイトの更新・アプリの公開）は外す
const NOT_WORK = /ニュースリリース|リニューアル|^新しいアプリ/;
const isWork = (t) => !NOT_WORK.test(t) && /受託|導入/.test(t);
const kind = (t) => /舞台|ミュージカル/.test(t) ? '舞台・ミュージカル'
  : /FEST|Fes|ROCK|ISLAND|RUSH BALL|baSH|NUMBER SHOT|大夜祭|TAIMAN|24時間テレビ|フェス/i.test(t) ? 'フェス・大型イベント'
  : 'ツアー・ライブ';

const works = posts.map(p => ({ date: p.date.slice(0, 10), link: p.link, title: decode(p.title.rendered) }))
  .filter(w => isWork(w.title)).sort((a, b) => b.date.localeCompare(a.date));
if (works.length < MIN) { console.error(`実績が ${works.length} 件しか取れませんでした（${MIN} 件未満）。書きません`); process.exit(1); }

const optim = works.filter(w => /OPT!M|オプティム/i.test(w.title)).length;
const fes = works.filter(w => kind(w.title) === 'フェス・大型イベント').length;
const [fy, fm] = works[works.length - 1].date.split('-'); const first = `${fy}年${Number(fm)}月`;
const years = [...new Set(works.map(w => w.date.slice(0, 4)))];

// 見出しの「〜を受託しました。物販専用アプリ…」を、一覧で読みやすい「名前」と「やったこと」に分ける
function split(t) {
  const m = t.match(/^(.*?)(?:の|にて|での|　|\s)*(会場物販運営|アーティスト物販会場運営|アーティスト物販運営|現地物販|会場物販|オフィシャルグッズ|オフィシャル物販|会場受け取りサイト|会場物販の受託|物販アプリ|事前引取)/);
  const name = (m ? m[1] : t).replace(/^今年も/, '').trim() || t;
  const does = [];
  if (/会場物販|現地物販|物販運営|物販会場運営/.test(t)) does.push('会場物販の運営');
  if (/OPT!M|オプティム/i.test(t)) does.push('OPT!M の導入');
  if (/受け取りサイト|事前引取|スマート受付/.test(t)) does.push('会場受け取り');
  if (/アイスバッグ|アイスチャージ/.test(t)) does.push('アイスバッグ・アイスチャージ');
  return { name: name.length > 3 ? name : t, does: does.length ? does : ['会場物販の運営'] };
}

const rows = (y) => works.filter(w => w.date.startsWith(y)).map(w => {
  const s = split(w.title);
  return `<li class="jw"><time datetime="${w.date}">${w.date.slice(5).replace('-', '/')}</time><span class="jw__kind">${kind(w.title)}</span><a href="${esc(w.link)}" class="jw__name">${esc(s.name)}</a><span class="jw__does">${s.does.map(esc).join('・')}</span></li>`;
}).join('\n');

const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'CollectionPage', name: '導入実績｜株式会社サイテキ', url: `${SITE}/jisseki/`, inLanguage: 'ja',
      description: `ライブ・フェス・舞台の会場物販の運営と、物販専用アプリ OPT!M の導入実績（${first}以降に公開した ${works.length} 件）。`,
      about: { '@type': 'Organization', name: '株式会社サイテキ', url: `${SITE}/` },
      mainEntity: { '@type': 'ItemList', numberOfItems: works.length, itemListElement: works.map((w, i) => ({ '@type': 'ListItem', position: i + 1, name: w.title, url: w.link })) } },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'トップ', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: '導入実績', item: `${SITE}/jisseki/` }] },
  ],
};

const title = 'イベント物販の導入実績｜ライブ・フェス・舞台の会場物販とOPT!M｜株式会社サイテキ';
const desc = `株式会社サイテキの導入実績。ライブツアー・音楽フェス・舞台の会場物販の運営と、物販専用アプリ OPT!M（オプティム）の導入を、${first}以降のお知らせから ${works.length} 件まとめました。`;

const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/jisseki/">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/assets/brand/warehouse-2.jpg">
<meta property="og:type" content="website">
<link rel="stylesheet" href="/assets/css/figma-design.css">
<link rel="stylesheet" href="/assets/css/lp.css">
<style>
  .lp-hero__bg { background-image: url('/assets/brand/warehouse-2.jpg'); filter: blur(2px) brightness(.5); transform: scale(1.04); }
  .js-stats { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin:32px 0 0; }
  .js-stat { background:#fff; border:1px solid #d9dee5; border-radius:8px; padding:24px; text-align:center; }
  .js-stat b { display:block; font-size:40px; line-height:1.2; color:var(--brand-blue); }
  .js-stat span { font-size:14px; color:#3d4650; }
  .js-voice { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; }
  .js-voice div { background:#fff; border-radius:8px; padding:24px; border:1px solid #d9dee5; }
  .js-voice b { display:block; font-size:32px; color:var(--brand-blue); line-height:1.2; margin-bottom:8px; }
  .js-voice p { margin:0; font-size:15px; line-height:1.7; }
  .js-note { font-size:13px; color:#5b6470; margin-top:16px; }
  .js-note a { color:var(--brand-blue); text-decoration:underline; }
  .js-year { margin:40px 0 0; }
  .js-year h3 { font-size:22px; margin:0 0 8px; padding-bottom:8px; border-bottom:2px solid #101820; }
  .js-list { list-style:none; margin:0; padding:0; }
  .jw { display:grid; grid-template-columns:56px 150px 1fr; gap:4px 16px; align-items:baseline; padding:12px 0; border-bottom:1px solid #e3e7ec; }
  .jw time { font-size:14px; color:#5b6470; font-variant-numeric:tabular-nums; }
  .jw__kind { font-size:12px; font-weight:700; color:#3d4650; border:1px solid #9aa3ad; border-radius:4px; padding:2px 8px; justify-self:start; }
  .jw__name { font-weight:700; color:#101820; text-decoration:none; min-height:24px; }
  .jw__name:hover, .jw__name:focus-visible { text-decoration:underline; }
  .jw__does { grid-column:3; font-size:14px; color:#3d4650; }
  @media (max-width: 720px) {
    .js-stats, .js-voice { grid-template-columns:1fr; }
    .jw { grid-template-columns:48px 1fr; }
    .jw__kind { grid-column:2; }
    .jw__name, .jw__does { grid-column:1 / -1; }
  }
</style>
<link rel="icon" href="${SITE}/wordpress/wp-content/uploads/2023/01/cropped-favicon-32x32.png" sizes="32x32">
<link rel="apple-touch-icon" href="${SITE}/wordpress/wp-content/uploads/2023/01/cropped-favicon-180x180.png">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<!-- Google tag（GA4） -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-477PYR1XK8"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-477PYR1XK8');
</script>
</head>
<body class="lp">

<header class="lp-header">
  <a href="/" aria-label="株式会社サイテキ トップへ"><img src="/assets/brand/logo-white.png" alt="株式会社サイテキ" width="140" height="28"></a>
  <a href="/contact-from/" class="lp-btn lp-btn--sm">相談する</a>
</header>

<main>
<section class="lp-hero">
  <div class="lp-hero__bg" aria-hidden="true"></div>
  <div class="lp-hero__shade" aria-hidden="true"></div>
  <div class="lp-hero__inner">
    <div>
      <span class="lp-hero__tag">導入実績 ／ ライブ・フェス・舞台</span>
      <h1>会場の物販を、<br>現場で回してきました。</h1>
      <p class="lp-hero__lead">サイテキは、ライブやイベントのグッズ制作・通販・会場での物販・発送までを担うイベント物販の運営会社です。<br>このページでは、お知らせで公開してきた会場物販の運営と OPT!M（オプティム）の導入をまとめています。</p>
      <div class="lp-hero__ctas">
        <a href="/contact-from/" class="lp-btn">相談する</a>
        <a href="tel:0368685533" class="lp-hero__tel">お電話 03-6868-5533</a>
      </div>
    </div>
  </div>
</section>

<section class="lp-section lp-section--soft">
  <div class="lp-wrap">
    <div class="lp-head">
      <span class="lp-kicker">NUMBERS</span>
      <h2>公開している実績</h2>
      <p>${first}以降にお知らせで公開したものです。公開していない案件は含みません。</p>
    </div>
    <div class="js-stats">
      <div class="js-stat"><b>${works.length}件</b><span>会場物販の運営・導入のお知らせ</span></div>
      <div class="js-stat"><b>${optim}件</b><span>うち 物販専用アプリ OPT!M を導入</span></div>
      <div class="js-stat"><b>${fes}件</b><span>うち 音楽フェス・大型イベント</span></div>
    </div>
  </div>
</section>

<section class="lp-section">
  <div class="lp-wrap">
    <div class="lp-head">
      <span class="lp-kicker">VOICE</span>
      <h2>来場者は、事前注文をどう使ったか</h2>
      <p>野外音楽フェス RUSH BALL 2026 の来場者アンケート（回答 71人）より。</p>
    </div>
    <div class="js-voice">
      <div><b>87.5%</b><p>OPT!M・ファストパスを事前に知っていた 40人のうち、どちらかを使った人の割合</p></div>
      <div><b>85.7%</b><p>使った 35人のうち、「よかった」と答えた人の割合</p></div>
      <div><b>0人</b><p>会場で初めて知った 6人のうち、使った人。<br>事前の告知が利用を左右します</p></div>
    </div>
    <p class="js-note">OPT!M（オプティム）は、並んでいる間に欲しい商品をスマホで選んでおける物販専用アプリです。回答者 71人のうち 30人（42.3%）が OPT!M を使いました。<a href="/optim.html">OPT!M について詳しく</a></p>
  </div>
</section>

<section class="lp-section lp-section--soft">
  <div class="lp-wrap">
    <div class="lp-head">
      <span class="lp-kicker">WORKS</span>
      <h2>年ごとの実績</h2>
      <p>名前を押すと、当時のお知らせが開きます。</p>
    </div>
${years.map(y => `    <div class="js-year">
      <h3>${y}年</h3>
      <ul class="js-list">
${rows(y)}
      </ul>
    </div>`).join('\n')}
  </div>
</section>

<section class="lp-section lp-section--dark">
  <div class="lp-wrap lp-wrap--narrow" style="text-align:center">
    <h2 style="color:#fff">ツアー・フェス・展示の物販、まずはご相談ください</h2>
    <p style="color:rgba(255,255,255,.85)">会場の広さ・来場者数・販売したい商品をうかがい、売り場・レジ・事前注文・発送までの形をご提案します。</p>
    <p><a href="/contact-from/" class="lp-btn">相談する</a></p>
    <p style="color:rgba(255,255,255,.85);font-size:14px">関連：<a href="/genchi-busshou.html" style="color:#fff">現地物販運営</a> ／ <a href="/nfc/" style="color:#fff">NFCタグ物販</a> ／ <a href="/column/event-merch-outsourcing-how-to-choose.html" style="color:#fff">物販代行会社の選び方</a></p>
  </div>
</section>
</main>

<footer class="lp-footer">
  <a href="/"><img src="/assets/brand/logo-white.png" alt="株式会社サイテキ" width="140" height="28"></a>
  <p style="color:rgba(255,255,255,.7);font-size:14px">株式会社サイテキ　〒104-0033 東京都中央区新川1-3-21<br>TEL 03-6868-5533 ／ <a href="${SITE}/privacy-policy/">個人情報保護方針</a> ／ <a href="${SITE}/company-info/">会社概要</a></p>
</footer>
</body>
</html>
`;

mkdirSync(path.join(ROOT, 'jisseki'), { recursive: true });
writeFileSync(path.join(ROOT, 'jisseki', 'index.html'), html, 'utf8');
console.log(`jisseki/index.html を書きました: 実績 ${works.length} 件（OPT!M ${optim}・フェス ${fes}）・${years.join('/')}`);
