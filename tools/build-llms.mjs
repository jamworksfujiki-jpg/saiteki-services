// llms.txt（AI の検索・要約向けの案内）を作る。コラムは column/*.html の題と説明から拾う。
// 使い方: node tools/build-llms.mjs → llms.txt を書く
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://saiteki-net.jp';
const un = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const meta = f => { const h = readFileSync(path.join(ROOT, f), 'utf8'); return { noindex: /name="robots"[^>]*noindex/.test(h), title: un((h.match(/<title>([^<]*)<\/title>/) || [])[1] || '').replace(/｜株式会社サイテキ.*$/, '').trim(), desc: un((h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '') }; };
const line = (f, url) => { const m = meta(f); if (m.noindex || !m.title) return null; return `- [${m.title}](${SITE}${url}): ${m.desc}`; };
const services = [['genchi-busshou.html'], ['tsuhan.html'], ['seizou.html'], ['system.html'], ['optim.html'], ['postim.html'], ['ectim.html'], ['nfc/index.html', '/nfc/'], ['hassou/index.html', '/hassou/']].map(([f, u]) => line(f, u || '/' + f)).filter(Boolean);
const cols = readdirSync(path.join(ROOT, 'column')).filter(f => f.endsWith('.html') && f !== 'index.html').map(f => line('column/' + f, '/column/' + f)).filter(Boolean);
if (services.length < 7 || cols.length < 10) { console.error('件数が少なすぎる。書かずに終わります', services.length, cols.length); process.exit(1); }
const top = meta('index.html');
const out = `# 株式会社サイテキ

> ${top.desc}

株式会社サイテキ（本社：東京都中央区新川1-3-21）は、イベント物販の運営会社です。グッズの製造の提案、会場での販売、通販、配送、レジや注文のシステムの貸し出しまでを自社で行います。お問い合わせ: ${SITE}/contact-from/

## サービス
${services.join('\n')}

## コラム（イベント物販の主催者向けの解説）
${cols.join('\n')}
- [コラム一覧](${SITE}/column/)

## 実績
- [導入実績（ライブ・フェス・舞台の会場物販と OPT!M）](${SITE}/jisseki/): ${meta('jisseki/index.html').desc}

## 会社情報
- [会社概要](${SITE}/company-info/)
- [会社の沿革](${SITE}/history/)
- [新着情報](${SITE}/topic/)
- [PR TIMES（プレスリリース）](https://prtimes.jp/main/html/searchrlp/company_id/120041)
- [note](https://note.com/saiteki_note)
- [X](https://x.com/saiteki_co_jp)
`;
writeFileSync(path.join(ROOT, 'llms.txt'), out);
console.log('llms.txt: サービス', services.length, '・コラム', cols.length);
