// トップの「最新情報」の控え（JS が動かないときに見える3件）を、WordPress のお知らせの新しい順3件で書き直す。
//   使い方: node update-news.mjs        … index.html を書き換える
//           node update-news.mjs --check … 書き換えが要るかだけ見る（要るなら exit 1）
// 画面では、下の <script> が開くたびに同じ API から新しい3件を読み直す。ここで作るのは読み込めなかったときの控え。
// 取得に失敗したら index.html は書き換えずに exit 2（古い控えに新しい日付を付けない）。
import { readFileSync, writeFileSync } from "node:fs";

const API = "https://saiteki-net.jp/wp-json/wp/v2/posts?categories=1&per_page=3&_fields=date,link,title";
const FILE = new URL("./index.html", import.meta.url);
const START = "<!-- news:start（update-news.mjs が書く・手で直さない） -->";
const END = "<!-- news:end -->";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const decode = (s) => String(s)
  .replace(/<[^>]*>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

let posts;
try {
  const r = await fetch(API, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  posts = await r.json();
  if (!Array.isArray(posts) || posts.length === 0) throw new Error("お知らせが0件");
  for (const p of posts) {
    if (!/^https:\/\/saiteki-net\.jp\//.test(p.link || "") || !p.date || !p.title?.rendered) throw new Error("想定外の形: " + JSON.stringify(p).slice(0, 120));
  }
} catch (e) {
  console.error("お知らせを取得できませんでした。index.html は書き換えていません:", e.message);
  process.exit(2);
}

const items = posts.map((p) => `      <li>
        <a href="${esc(p.link)}" class="news-item">
          <span class="news-date">${esc(p.date.slice(0, 10).replace(/-/g, "."))}</span>
          <span class="news-badge">お知らせ</span>
          <span class="news-text">${esc(decode(p.title.rendered))}</span>
        </a>
      </li>`).join("\n");

const html = readFileSync(FILE, "utf-8");
const a = html.indexOf(START), b = html.indexOf(END);
if (a < 0 || b < a) { console.error("index.html に news:start / news:end の印がありません"); process.exit(3); }
const next = html.slice(0, a + START.length) + "\n" + items + "\n      " + html.slice(b);
if (next === html) { console.log("変更なし（最新の3件と同じ）"); process.exit(0); }
if (process.argv.includes("--check")) { console.log("控えが古い（書き換えが要る）"); process.exit(1); }
writeFileSync(FILE, next);
console.log("書き換えました:", posts.map((p) => p.date.slice(0, 10)).join(" / "));
