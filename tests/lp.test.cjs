// トップページ（index.html・lp.js）。CMO AI 型の型そのもの（区切りの順番・CTA 色・導入事例と活用例）は tests/lp-cmo.test.mjs。
// ここでは報告革命として守ること（0円・申し込み先・LINE・計測・構造化データ・動画・SEO）を確かめる。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeElement, recorder, memoryStorage } = require("./helpers/fake-dom.cjs");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const lpScript = fs.readFileSync(path.join(root, "lp.js"), "utf8");
const SIGNUP_URL = "https://app.hokokukakumei.com/signup";
const LINE_URL = "https://lin.ee/RuumZrp";

const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].slice(1).map((m) => [m[1], m[2] ?? ""]));
const strip = (text) => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const graph = () => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
const local = (ref) => path.join(root, ref.replace(/^\.\//, "").replace(/^https:\/\/hokokukakumei\.com\//, ""));

test("主な行動は「無料ではじめる」：すべて /signup を同じタブで開き、置き場所がそろっている", () => {
  const links = [...html.matchAll(/<a\b[^>]*\bdata-cta="[^"]*"[^>]*>/g)].map((m) => attributes(m[0]));
  for (const link of links) {
    assert.equal(link.href, SIGNUP_URL);
    assert.equal(link.target, undefined, "申し込みは同じタブで開く");
    assert.match(link.class, /\bbtn-cta\b/);
  }
  assert.deepEqual(links.map((l) => l["data-cta"]).sort(), ["final", "header", "hero", "menu", "middle", "mobile", "price"].sort());
  assert.doesNotMatch(html, /<form\b/);
  assert.doesNotMatch(html, /\/api\//);
});

test("LINE はフッターの「お問い合わせ」だけ：相談をすすめるリンクは置かない（2026-12-06 オーナー「無料なので」）", () => {
  const links = [...html.matchAll(/<a\b[^>]*href="https:\/\/lin\.ee[^"]*"[^>]*>/g)].map((m) => attributes(m[0]));
  for (const link of links) {
    assert.equal(link.href, LINE_URL);
    assert.equal(link.target, "_blank");
    assert.match(link.rel, /noopener/);
    assert.doesNotMatch(link.class || "", /btn-cta/);
  }
  assert.deepEqual(links.map((l) => l["data-line-cta"]), ["footer"]);
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const word of ["LINEで相談", "画面の説明を聞", "ご相談", "line-note"]) assert.ok(!withoutComments.includes(word), word);
});

test("0円の書き方：料金はフリープラン0円だけ。プロプラン・保存容量・オプションは書かない（2026-12-06 オーナー指示）", () => {
  const price = html.match(/<section class="section price"[\s\S]*?<\/section>/)[0];
  assert.match(price, /<h3>フリープラン<\/h3>[\s\S]*?<b>0<\/b>/);
  for (const fact of ["人数の制限なし", "クレジットカードの登録はいりません", "無料ではじめる"]) {
    assert.ok(price.includes(fact), fact);
  }
  // 見える文にも構造化データにも、プロプラン・保存容量・オプションの料金を書かない（保存容量は利用規約にだけある）
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");
  for (const word of ["プロプラン", "プロ機能", "保存容量", "5GB", "10GB", "550", "1,100円", "55,000円", "第11条"]) {
    assert.ok(!withoutComments.includes(word), word);
  }
  assert.doesNotMatch(html, /data-section="capacity"|data-capacity-calc/);
  assert.doesNotMatch(html, /ずっと無料/);
  const software = graph().find((item) => item["@type"] === "SoftwareApplication");
  assert.deepEqual(software.offers.map((o) => [o.name, o.price, o.priceCurrency]), [["フリープラン", "0", "JPY"]]);
  const description = html.match(/<meta name="description" content="([^"]+)"/)[1];
  assert.match(description, /0円/);
  // 経費精算は会社ごとの設定でだけ出る機能なので、無料の機能として並べない
  assert.doesNotMatch(html, /経費精算/);
  // AI連携は鍵でつなぐ AI だけ（ChatGPT・claude.ai の画面からはまだつなげない）
  assert.ok(software.featureList.includes("AI連携（Claude Code・Codex など）"));
});

test("ページ内で参照するローカルのファイル（画像・動画・ポスター）がすべてあり、埋め忘れがない", () => {
  const refs = [...html.matchAll(/(?:src|href|poster|data-src|data-src-pc|data-src-sp|data-poster-pc|data-poster-sp)="(\.\/[^"#?]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length > 30);
  for (const ref of new Set(refs)) assert.ok(fs.existsSync(local(ref)), `${ref} がない`);
  const og = html.match(/property="og:image" content="([^"]+)"/)[1];
  assert.ok(fs.existsSync(local(og)), og);
  assert.doesNotMatch(html, /__[A-Z_]+__|\{\{/, "埋め忘れ");
});

test("見出し・画像・ページ内リンク・アイコンの構造が保たれている", () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  // h1 は何のアプリか（小さなラベル）・一番言いたい価値・ロゴの行（サービス名）をまとめたもの（用途別ページと同じ形。見た目は3段）
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1];
  assert.match(strip(h1), /^グループLINEの次に使う業務連絡アプリ まだ確認していない人が名前で分かる 報告革命$/);
  assert.match(h1, /<span class="hero-label">[\s\S]*?<span class="hero-title">[\s\S]*?<span class="hero-brand">[\s\S]*?<span>報告革命<\/span>/);
  assert.doesNotMatch(h1, /<(?:p|div)\b/, "h1 の中は文の部品（span）だけ");
  for (const img of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(img[0], /\balt="/, `alt がない: ${img[0].slice(0, 80)}`);
    assert.match(img[0], /\bwidth="\d+"\s+height="\d+"/, `寸法がない: ${img[0].slice(0, 80)}`);
  }
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const hash of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(hash[1]), `#${hash[1]} の行き先がない`);
  for (const use of html.matchAll(/<use href="#([^"]+)"/g)) assert.ok(ids.has(use[1]), `#${use[1]} のアイコンがない`);
  // 用途別ページへのリンクは、フッターと FAQ の両方に置く
  assert.match(html, /<a href="\/nippo-app">日報アプリとして<\/a>/);
  assert.match(html, /<a href="\/shanai-sns">社内SNSとして<\/a>/);
});

test("構造化データのFAQが、ページに見えている質問と答えに一致する", () => {
  const faqPage = graph().find((item) => item["@type"] === "FAQPage");
  const visible = [...html.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [strip(m[1]), strip(m[2])]);
  assert.ok(visible.length >= 15);
  assert.deepEqual(faqPage.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
});

test("無音ループ動画：静止画を先に出し、動画は押さなくても見えたときだけ読み込む。軽さを守る", () => {
  const roots = [...html.matchAll(/<div class="[^"]*loop-video[^"]*" data-loop-video>[\s\S]*?<\/video>/g)].map((m) => m[0]);
  assert.equal(roots.length, 5, "ファーストビュー1本・機能のタブ4本");
  for (const block of roots) {
    const video = attributes(block.match(/<video\b[^>]*>/)[0]);
    for (const key of ["muted", "loop", "playsinline"]) assert.ok(key in video, key);
    assert.equal(video.preload, "none");
    assert.equal(video.autoplay, undefined);
    assert.equal(video["data-start"], "0.5", "最初のコマ（白いフェード）を飛ばす");
    const size = fs.statSync(local(video["data-src"])).size;
    const limit = video["data-src"].includes("hero-") ? 1.5 : 3;
    assert.ok(size < limit * 1024 * 1024, `${video["data-src"]} が重い（${size}バイト）`);
  }
  // ファーストビューの静止画は先読みする
  const heroPoster = roots[0].match(/<img\b[^>]*src="([^"]+)"/)[1];
  assert.match(html, new RegExp(`<link rel="preload" as="image" href="${heroPoster.replace(/[.]/g, "\\.")}"`));
});

test("説明動画：押してから読み込み、横長と縦型・ポスター・構造化データがそろっている", () => {
  const video = attributes(html.match(/<video class="movie-video"[\s\S]*?>/)[0]);
  assert.equal(video.preload, "none");
  assert.equal(video.src, undefined, "押すまで src を入れない");
  // 3分の版の第2版（2026-12-05）はカノエくんの音声解説つき。音ありで再生する（data-has-audio を付ける。押してから再生するので音ありでも始まる）
  assert.equal(video["data-has-audio"], "");
  // 計測の名前は音声なしの版（3min）と分ける
  assert.notEqual(attributes(html.match(/<dialog class="movie-dialog"[^>]*>/)[0])["data-video-id"], "3min");
  for (const key of ["data-src-pc", "data-src-sp"]) {
    const size = fs.statSync(local(video[key])).size;
    assert.ok(size < 12 * 1024 * 1024, `${video[key]} が重い（${size}バイト）`);
  }
  // 計測の動画の名前（data-video-id）と構造化データの @id をそろえる
  const dialog = attributes(html.match(/<dialog class="movie-dialog"[^>]*>/)[0]);
  assert.match(dialog["data-video-id"], /^[a-z0-9]+$/);
  const movie = graph().find((item) => item["@id"] === `https://hokokukakumei.com/#video-${dialog["data-video-id"]}`);
  assert.ok(movie, "説明動画の構造化データがない");
  assert.match(movie.duration, /^PT(\d+M)?\d+S$/);
  for (const url of [movie.contentUrl, movie.thumbnailUrl]) assert.ok(fs.existsSync(local(url)), url);
  // 札の尺（M:SS）と構造化データの尺が同じ
  const [, m = "0", s] = movie.duration.match(/^PT(?:(\d+)M)?(\d+)S$/);
  const label = html.match(/<span class="movie-time">([^<]+)<\/span>/)[1];
  assert.equal(label, `${Number(m)}:${String(s).padStart(2, "0")}`);
});

test("株式会社AXの紹介動画：18:54〜25:26 の場面へのリンクは残し、構造化データの VideoObject には入れない", () => {
  // ページに埋め込んでいない他社の動画なので、トップページの VideoObject にはしない（動画の検索結果の対象外）。リンクと llms.txt には残す
  assert.match(html, /watch\?v=Fr8tt8u1sz8&amp;t=1134s/);
  assert.match(html, /18:54〜25:26/);
  assert.equal(graph().find((item) => item["@id"] === "https://hokokukakumei.com/#video-ax"), undefined);
  assert.doesNotMatch(html, /#video-ax|Fr8tt8u1sz8\/maxresdefault|youtube\.com\/embed\/Fr8tt8u1sz8/);
  assert.deepEqual(graph().filter((item) => item["@type"] === "VideoObject").map((item) => item["@id"]), ["https://hokokukakumei.com/#video-3minvoice"]);
  assert.match(fs.readFileSync(path.join(root, "llms.txt"), "utf8"), /watch\?v=Fr8tt8u1sz8&t=1134s/);
});

test("構造化データ：運営会社の所在地は特商法の表記と同じ、評価（星）は書かない", () => {
  const software = graph().find((item) => item["@type"] === "SoftwareApplication");
  assert.ok(software.alternateName.includes("Hokoku Kakumei"));
  const organization = graph().find((item) => item["@type"] === "Organization");
  assert.equal(organization.alternateName, "KANOE Inc.");
  assert.deepEqual(organization.address, {
    "@type": "PostalAddress",
    postalCode: "140-0014",
    addressRegion: "東京都",
    addressLocality: "品川区",
    streetAddress: "大井3-18-18 REX Oimachi 1F",
    addressCountry: "JP",
  });
  assert.doesNotMatch(html, /aggregateRating|"review"/);
  // ページの JSON-LD はすべて読める
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => JSON.parse(m[1]));
});

test("キャッシュ：ファイル名に日付の入った assets は1年キャッシュ（中身を変えるときはファイル名を変える）", () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const sources = config.headers.map((rule) => rule.source);
  const dated = config.headers.find((rule) => rule.source.startsWith("/assets/") && rule.source.includes("20[0-9]"));
  assert.ok(dated, "日付入りの assets の規則がない");
  assert.ok(sources.indexOf(dated.source) > sources.indexOf("/assets/(.*)"), "あとに書いた規則が優先されるので、/assets/(.*) より後ろに置く");
  assert.deepEqual(dated.headers, [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]);
  // path-to-regexp の書き方を、実際のファイル名に当てて確かめる（:name などは使っていない）
  const pattern = new RegExp(`^${dated.source.replace("(", "(?:")}$`);
  assert.match("/assets/og-image-20261205.png", pattern);
  assert.match("/assets/video/hero-bulletin-20261206-poster-400w.webp", pattern);
  assert.doesNotMatch("/assets/og-image.png", pattern);
  assert.doesNotMatch("/assets/screens/glass-orange/timeline-480w.webp", pattern);
});

test("画像：大きな画面写真は 480px の版を srcset で出し、ファーストビューの静止画は 400・600・800px から選ぶ（寸法は元のまま）", () => {
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => attributes(m[0]));
  const screens = imgs.filter((img) => /assets\/(?:screens|cases)\/glass-orange\/[a-z-]+\.webp$/.test(img.src) && !img.src.endsWith("-pc.webp"));
  assert.ok(screens.length >= 25);
  for (const img of screens) {
    const small = img.src.replace(/\.webp$/, "-480w.webp");
    assert.ok(img.srcset && img.srcset.startsWith(`${small} 480w, ${img.src} 780w`), img.src);
    assert.ok(img.sizes, img.src);
    assert.ok(fs.existsSync(local(small)), small);
    assert.equal(img.width, "780", img.src);
  }
  const hero = imgs.find((img) => img.src.includes("hero-bulletin-20261206-poster.webp"));
  assert.match(hero.srcset, /poster-400w\.webp 400w, .*poster-600w\.webp 600w, .*poster\.webp 800w/);
  assert.deepEqual([hero.width, hero.height], ["800", "1000"]);
  for (const ref of hero.srcset.split(", ").map((s) => s.split(" ")[0])) assert.ok(fs.existsSync(local(ref)), ref);
  assert.match(html, /<link rel="preload" as="image" href="[^"]+" imagesrcset="[^"]*poster-400w\.webp 400w[^"]*" imagesizes="[^"]+"/);
});

test("解析：スタブ→Vercelの解析→Metaピクセル→lp.js の順。GA4 とピクセルは本番のドメインだけ", () => {
  const stub = html.indexOf("window.va = window.va ||");
  const insights = html.indexOf('<script src="/_vercel/insights/script.js" defer></script>');
  const pixel = html.indexOf('<script src="./meta-pixel.js" defer></script>');
  const main = html.indexOf('<script src="./lp.js" defer></script>');
  assert.ok(stub > 0 && insights > stub && pixel > insights && main > pixel);
  assert.match(html, /gtag\/js\?id=G-C5X5KD0WKV/);
  assert.match(html, /gtag\("config", "G-C5X5KD0WKV"\)/);
  assert.match(html, /location\.hostname === "hokokukakumei\.com"/);
  assert.ok(html.indexOf("function gtag()") < main);
  assert.match(html, /Meta Platforms, Inc\. の計測タグ/);

  const pixelScript = fs.readFileSync(path.join(root, "meta-pixel.js"), "utf8");
  const run = (hostname) => {
    const inserted = [];
    const window = { location: { hostname } };
    const document = {
      createElement: () => ({}),
      getElementsByTagName: () => [{ parentNode: { insertBefore: (el) => inserted.push(el) } }],
    };
    vm.runInNewContext(pixelScript, { window, document });
    return { window, inserted };
  };
  const live = run("hokokukakumei.com");
  assert.deepEqual(JSON.parse(JSON.stringify(live.window.fbq.queue.map((args) => [...args]))), [["init", "2124222891542582"], ["track", "PageView"]]);
  assert.equal(live.inserted[0].src, "https://connect.facebook.net/en_US/fbevents.js");
  for (const host of ["localhost", "houkoku-kakumei-lp-git-main-kanoe.vercel.app"]) {
    const other = run(host);
    assert.equal(other.window.fbq, undefined, host);
    assert.equal(other.inserted.length, 0, host);
  }
});

test("SEO：タイトル・説明文・canonical・www と vercel.app の転送・llms.txt がそろっている", () => {
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.match(title, /^報告革命｜/, "サービス名はタイトルの先頭");
  assert.match(title, /0円/);
  const description = html.match(/<meta name="description" content="([^"]+)"/)[1];
  assert.ok(description.length >= 70 && description.length <= 130, `説明文は ${description.length} 文字`);
  assert.match(html, /<link rel="canonical" href="https:\/\/hokokukakumei\.com\/" \/>/);
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  for (const host of ["www.hokokukakumei.com", "houkoku-kakumei-lp.vercel.app"]) {
    const rules = config.redirects.filter((r) => r.has && r.has.some((h) => h.type === "host" && h.value === host));
    assert.deepEqual(rules.map((r) => [r.source, r.destination, r.permanent]), [
      ["/", "https://hokokukakumei.com/", true],
      ["/:path+", "https://hokokukakumei.com/:path+", true],
    ], host);
  }
  const llms = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
  assert.match(llms, /^# 報告革命/);
  assert.match(llms, /https:\/\/app\.hokokukakumei\.com\/signup/);
  assert.match(llms, /フリープランは0円/);
  assert.match(llms, /https:\/\/lin\.ee\/RuumZrp/);
  assert.doesNotMatch(llms, /料金：1アカウントあたり月額550円/);
  assert.doesNotMatch(llms, /プロプラン|5GB|保存容量/);
});

test("Webフォントを読み込まず端末の文字を使い、CSS・JSにはキャッシュ期間を付けない", () => {
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(fs.readFileSync(path.join(root, "lp-base.css"), "utf8"), /--font:\s*"Hiragino Sans"/);
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  for (const rule of config.headers) {
    const cache = rule.headers.find((h) => h.key.toLowerCase() === "cache-control");
    if (!cache) continue;
    assert.doesNotMatch(rule.source, /\.css|\.js|script|styles|lp/, `${rule.source} に Cache-Control がある`);
  }
});

// ---------- lp.js の計測と説明動画 ----------

function setupLp({ search = "", sessionStorage, va, gtag, fbq, portrait = false } = {}) {
  const signupLinks = ["header", "hero", "mobile"].map((place) => new FakeElement({ "data-cta": place }));
  const lineLinks = ["middle", "final"].map((place) => new FakeElement({ "data-line-cta": place }));
  const appLinks = ["ios", "android"].map((store) => new FakeElement({ "data-app-link": store }));
  const videoLinks = [new FakeElement({ "data-video-link": "ax" })];
  const featureTabs = ["feature-bulletin", "feature-task"].map((id, i) => new FakeElement({ role: "tab", "aria-controls": id, text: `0${i + 1}${i ? "タスク" : "掲示板"}` }));
  const faqs = ["本当に0円で使えますか？"].map((question) => {
    const item = new FakeElement();
    item.selectors = { summary: new FakeElement({ text: question }) };
    return item;
  });
  const video = new FakeElement({
    "data-has-audio": "",
    "data-src-pc": "./assets/movie/wide.mp4",
    "data-poster-pc": "./assets/movie/wide.jpg",
    "data-src-sp": "./assets/movie/tall.mp4",
    "data-poster-sp": "./assets/movie/tall.jpg",
  });
  for (const key of ["src", "poster"]) {
    Object.defineProperty(video, key, { get: () => video.getAttribute(key), set: (value) => video.setAttribute(key, value) });
  }
  video.plays = 0;
  video.play = () => {
    video.plays += 1;
    return { catch() {} };
  };
  video.pause = () => {
    video.paused = true;
  };
  const dialog = new FakeElement({ "data-video-id": "3min" });
  dialog.selectors = { video };
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
    dialog.fire("close");
  };
  const openButton = new FakeElement();
  const window = {
    scrollY: 0,
    addEventListener() {},
    matchMedia: (query) => ({ matches: portrait && query.includes("portrait"), addEventListener() {} }),
    setTimeout: () => 0,
    clearTimeout() {},
    location: { search },
    sessionStorage,
    va,
    gtag,
    fbq,
  };
  const lists = {
    "[data-movie-open]": [openButton],
    "[data-cta]": signupLinks,
    "[data-line-cta]": lineLinks,
    "[data-app-link]": appLinks,
    "[data-video-link]": videoLinks,
    '[data-tabs] [role="tab"]': featureTabs,
    ".faq-list details": faqs,
  };
  const document = {
    querySelector: (selector) => (selector === "[data-movie-dialog]" ? dialog : null),
    querySelectorAll: (selector) => lists[selector] || [],
    getElementById: () => null,
    addEventListener() {},
    readyState: "complete",
  };
  vm.runInNewContext(lpScript, { window, document, URLSearchParams, Date });
  return { signupLinks, lineLinks, appLinks, videoLinks, featureTabs, faqs, dialog, video, openButton };
}

test("lp.js：「無料ではじめる」は Signup Click・signup_click・Lead、LINE は LINE Click・line_click・Contact", () => {
  const sent = recorder();
  const page = setupLp({ search: "?utm_source=note&utm_campaign=free_202701", sessionStorage: memoryStorage(), va: sent.va, gtag: sent.gtag, fbq: sent.fbq });
  page.signupLinks[1].fire("click");
  page.lineLinks[0].fire("click");
  assert.deepEqual(sent.events, [
    ["event", { name: "UTM Landing", data: { source: "note", campaign: "free_202701" } }],
    ["event", { name: "Signup Click", data: { position: "hero", source: "note" } }],
    ["event", "signup_click", { cta_position: "hero" }],
    ["track", "Lead", { content_name: "無料ではじめる", content_category: "hero" }],
    ["event", { name: "LINE Click", data: { position: "middle", source: "note" } }],
    ["event", "line_click", { cta_position: "middle" }],
    ["track", "Contact", { content_name: "LINE相談", content_category: "middle" }],
  ]);
});

test("lp.js：ストア・紹介動画のリンク、機能のタブ、FAQ を開いたことを GA4 に送る", () => {
  const ga = recorder();
  const page = setupLp({ gtag: ga.gtag });
  page.appLinks[1].fire("click");
  page.videoLinks[0].fire("click");
  page.featureTabs[1].fire("click");
  page.faqs[0].open = true;
  page.faqs[0].fire("toggle");
  assert.deepEqual(ga.events, [
    ["event", "app_store_click", { store: "android" }],
    ["event", "video_link_click", { video_id: "ax" }],
    ["event", "feature_tab_select", { feature_tab: "task" }],
    ["event", "faq_open", { faq_question: "本当に0円で使えますか？" }],
  ]);
});

test("lp.js：説明動画は押したときに読み込み、PC は横長・スマホの縦持ちは縦型。音ありで再生し、閉じたら止める", () => {
  const ga = recorder();
  const pc = setupLp({ gtag: ga.gtag });
  assert.equal(pc.video.getAttribute("src"), null, "押すまで読み込まない");
  pc.openButton.fire("click");
  assert.equal(pc.video.getAttribute("src"), "./assets/movie/wide.mp4");
  assert.equal(pc.video.getAttribute("poster"), "./assets/movie/wide.jpg");
  assert.equal(pc.video.muted, false, "data-has-audio があるので音ありで再生する");
  assert.equal(pc.dialog.open, true);
  assert.equal(pc.video.plays, 1);
  pc.video.fire("play");
  pc.video.fire("play");
  pc.video.fire("ended");
  pc.dialog.close();
  assert.equal(pc.video.paused, true);
  assert.deepEqual(ga.events, [
    ["event", "video_play", { video_id: "3min_wide", video_start: 0 }],
    ["event", "video_complete", { video_id: "3min_wide" }],
  ]);

  const spGa = recorder();
  const sp = setupLp({ gtag: spGa.gtag, portrait: true });
  sp.openButton.fire("click");
  assert.equal(sp.video.getAttribute("src"), "./assets/movie/tall.mp4");
  assert.ok(sp.dialog.classes.has("is-portrait"));
  sp.video.fire("play");
  assert.deepEqual(spGa.events, [["event", "video_play", { video_id: "3min_tall", video_start: 0 }]]);
});

test("lp.js：解析スクリプトも sessionStorage も無い環境でも動く", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.doesNotThrow(() => {
    const page = setupLp({ search: "?utm_source=x", sessionStorage: blocked });
    page.signupLinks[0].fire("click");
    page.lineLinks[0].fire("click");
    page.openButton.fire("click");
    page.video.fire("play");
  });
});

test("申し込みに要るもの：会社名・お名前・メールアドレスと、選ぶだけの業種・従業員数（アプリの申し込み画面と同じ。2026-12-06）", () => {
  // アプリの /signup は業種・従業員数のプルダウンが必須（kanoetokyo/hokokukakumei#333）。「メールアドレスだけ」とは書かない
  const pages = ["index.html", "nippo-app.html", "shanai-sns.html", "llms.txt"].map((name) => [name, fs.readFileSync(path.join(root, name), "utf8")]);
  for (const [name, text] of pages) {
    const visible = strip(text.replace(/<!--[\s\S]*?-->/g, ""));
    assert.doesNotMatch(visible, /メールアドレスだけ/, `${name} に「メールアドレスだけ」が残っている`);
    for (const mention of visible.match(/会社名・お名前・[^。]*?申し込/g) ?? []) {
      assert.match(mention, /業種/, `${name}: 「${mention}」に業種がない`);
      assert.match(mention, /従業員数/, `${name}: 「${mention}」に従業員数がない`);
    }
  }
  assert.match(strip(html), /会社名・お名前・メールアドレスを入れて業種と従業員数を選ぶだけで申し込めます。/);
});
