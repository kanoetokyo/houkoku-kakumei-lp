const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SITE_ORIGIN } = require("../api/_lib/blog/blocks");
const { STATIC_URLS, createHandlers } = require("../api/_lib/blog/handlers");

const root = path.join(__dirname, "..");
const pages = new Map();
for (const { file, loc } of STATIC_URLS) {
  const html = fs.readFileSync(path.join(root, file), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
  const links = [...html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map((m) => new URL(m[1], loc));
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  pages.set(new URL(loc).pathname, { html, graph, links, ids, loc });
}

test("静的ページは検索可能で、canonical・OG・WebPage が同じ正規URLを示す", () => {
  for (const [route, { html, graph, loc }] of pages) {
    assert.equal(loc, SITE_ORIGIN + route);
    assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]), [loc]);
    assert.equal(html.match(/<meta property="og:url" content="([^"]+)"/)[1], loc);
    const webPage = graph.find((n) => n["@type"] === "WebPage");
    assert.equal(webPage.url, loc);
    assert.equal(webPage.name, html.match(/<title>([^<]+)<\/title>/)[1]);
    assert.equal(webPage.description, html.match(/<meta name="description" content="([^"]+)"/)[1]);
    assert.match(html, /<meta name="robots" content="index, follow/, loc);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, loc);
  }
});

test("トップから全静的ページへたどれ、ページ内・ページ間のリンク先が存在する", () => {
  const reachable = new Set(["/"]);
  for (const route of reachable) {
    for (const url of pages.get(route).links) {
      if (url.origin !== SITE_ORIGIN || /^\/(blog|assets)\//.test(url.pathname) || url.pathname === "/blog") continue;
      const target = pages.get(url.pathname);
      assert.ok(target, `${route} → ${url.href} が静的ページにない`);
      if (url.hash) assert.ok(target.ids.has(decodeURIComponent(url.hash.slice(1))), `${route} → ${url.href} の id がない`);
      reachable.add(url.pathname);
    }
  }
  assert.deepEqual(reachable, new Set(pages.keys()));
});

test("/movie の初期HTMLに動画とポスターがあり、トップの動画・構造化データと一致する", () => {
  const { html, graph, loc } = pages.get("/movie");
  const movie = graph.find((n) => n["@type"] === "VideoObject");
  const homeMovie = pages.get("/").graph.find((n) => n["@type"] === "VideoObject");
  for (const key of ["@id", "name", "contentUrl", "thumbnailUrl", "duration", "uploadDate"]) {
    assert.equal(movie[key], homeMovie[key], key);
  }
  assert.equal(graph.find((n) => n["@type"] === "WebPage").mainEntity["@id"], movie["@id"]);
  assert.equal(movie.url, loc);
  const tag = html.match(/<video\b[^>]*>/)[0];
  assert.match(tag, /\bcontrols\b/);
  assert.match(tag, /preload="none"/);
  assert.doesNotMatch(tag, /\bautoplay\b/);
  for (const [attr, expected] of [["src", movie.contentUrl], ["poster", movie.thumbnailUrl]]) {
    const url = new URL(tag.match(new RegExp(`\\s${attr}="([^"]+)"`))[1], loc);
    assert.equal(url.href, expected);
    assert.ok(fs.statSync(path.join(root, url.pathname)).size > 0, url.pathname);
  }
});

test("/movie の目次・章別URL・Clip の秒数と見出しが台本に合う", () => {
  const { html, graph, loc } = pages.get("/movie");
  const clips = graph.find((n) => n["@type"] === "VideoObject").hasPart;
  const links = [...html.matchAll(/<a href="(\/movie\?t=\d+)"><span>(\d+):(\d{2})<\/span>([^<]+)<\/a>/g)];
  // 音声解説つきの3分版（2026-12-06）の目次と終端
  const times = [0, 13, 32, 59, 90, 132, 148, 180];
  assert.equal(links.length, times.length - 1);
  assert.equal(clips.length, links.length);
  links.forEach(([, href, m, s, name], i) => {
    assert.equal(Number(m) * 60 + Number(s), times[i]);
    assert.equal(SITE_ORIGIN + href, `${loc}?t=${times[i]}`);
    const clip = clips[i];
    assert.deepEqual([clip["@type"], clip.name, clip.url, clip.startOffset, clip.endOffset],
      ["Clip", name, SITE_ORIGIN + href, times[i], times[i + 1]]);
  });
});

test("サイトマップの画像はページ内にあり、動画1本の情報は視聴ページと一致する", async () => {
  let xml;
  await createHandlers(() => null).sitemap({}, { setHeader() {}, end(body) { xml = body; } });
  assert.match(xml, /xmlns:video="http:\/\/www.google.com\/schemas\/sitemap-video\/1.1"/);
  assert.match(xml, /xmlns:image="http:\/\/www.google.com\/schemas\/sitemap-image\/1.1"/);
  assert.equal(xml.match(/<video:video>/g).length, 1);
  for (const [, loc, entry] of xml.matchAll(/<url>\s*<loc>(.*?)<\/loc>([\s\S]*?)<\/url>/g)) {
    const { html, graph } = pages.get(new URL(loc).pathname);
    if (loc === SITE_ORIGIN + "/movie") {
      const video = graph.find((node) => node["@type"] === "VideoObject");
      for (const [tag, value] of Object.entries({ title: video.name, content_loc: video.contentUrl, thumbnail_loc: video.thumbnailUrl,
        publication_date: video.uploadDate, duration: 180 })) {
        assert.ok(entry.includes(`<video:${tag}>${value}</video:${tag}>`), tag);
      }
      assert.match(entry, /<video:description>[^<]+<\/video:description>/);
      assert.equal(video.duration, "PT3M0S");
    } else {
      const images = [...entry.matchAll(/<image:loc>(.*?)<\/image:loc>/g)];
      assert.ok(images.length > 0, loc);
      for (const [, image] of images) {
        const url = new URL(image);
        assert.equal(url.origin, SITE_ORIGIN);
        assert.ok(html.includes(url.pathname));
        assert.ok(fs.existsSync(path.join(root, url.pathname)));
      }
    }
  }
});

test("カノエの導入事例は通常日報の原文・音声入力の項目・返信例を区別し、初期HTMLに出典を置く", () => {
  const { html, graph, loc } = pages.get("/kanoe-case");
  const story = graph.find((n) => n["@type"] === "Article");
  assert.equal(story.mainEntityOfPage["@id"], loc + "#webpage");
  assert.equal(story.headline, html.match(/<h1>(.+)<\/h1>/)[1].replace("<br />", ""));
  assert.equal(story.author.name, "株式会社カノエ");
  for (const content of [html.match(/<article>([\s\S]*?)<\/article>/)[1], pages.get("/").html.match(/<article class="company-card case-story reveal">([\s\S]*?)<\/article>/)[1]]) {
    assert.match(content, /グループLINEに流すべきか、?迷うことがなくなりました/);
    assert.match(content, /パートさんから(日報で)?届きます/);
  }
  assert.equal(story.citation.length, 4);
  for (const url of story.citation) assert.ok(html.includes('href="' + url.replaceAll("&", "&amp;") + '"'));
  assert.equal(html.match(/<pre id="report-text">([\s\S]*?)<\/pre>/)[1],
    "お疲れ様でした💪\n本日も無事に業務完了しました📓\n退勤します❤️");
  assert.match(html, /Typeless[\s\S]*作業の内容[\s\S]*気づいたこと[\s\S]*改善したいこと[\s\S]*その日の気分/);
  assert.match(html, /返信画面の例です。人名や投稿は架空/);
  assert.match(html, /href="https:\/\/app.hokokukakumei.com\/signup" data-cta="case"/);
  assert.doesNotMatch(html, /作業時間を.{0,6}短縮|連絡漏れ.{0,6}(減|ゼロ)|全件返信/);
});

test("日報から生まれた改善3件にトップから直接移動でき、社内投稿へのリンクや添付は公開しない", () => {
  const { html, graph } = pages.get("/kanoe-case");
  assert.match(pages.get("/").html, /href="\/kanoe-case#improvements"/);
  const section = html.match(/<section id="improvements"[^>]*>([\s\S]*?)<\/section>/)[1];
  const examples = [...section.matchAll(/<li>([\s\S]+?)<\/li>/g)].map((item) => item[1]);
  assert.equal(examples.length, 3);
  assert.match(examples[0], /日報（通常）[\s\S]*日報（読んでほしい）/);
  assert.match(examples[1], /予約フォームに駐車スペースの記入欄/);
  assert.match(examples[2], /予約システム[\s\S]*メニュー名やカテゴリ名/);
  assert.doesNotMatch(section, /https?:|<img|<video|<blockquote|@|[a-f0-9]{8}-[a-f0-9]{4}-/i);
  assert.match(section, /要約しました/);
  const article = graph.find((n) => n["@type"] === "Article");
  assert.equal(article.description, graph.find((n) => n["@type"] === "WebPage").description);
  assert.match(article.description, /3つの業務改善/);
});
