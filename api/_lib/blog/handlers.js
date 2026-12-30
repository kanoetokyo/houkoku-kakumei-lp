"use strict";

// Vercel Functions の中身。store（Notion の読み出し）を差し替えてテストできるようにしている。
const { SITE_ORIGIN, blocksToHtml, escapeHtml } = require("./blocks");
const { IMAGE_WIDTHS, imageProxyUrl } = require("./notion");
const { BLOG_DESCRIPTION, BLOG_NAME, isoDay, relatedPosts, renderArticlePage, renderListPage, renderMessagePage } = require("./pages");

// Notion の更新は最大5分で反映（おそうじノートと同じ）
const HTML_CACHE = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";
const SHORT_CACHE = "public, max-age=0, s-maxage=60";
const IMAGE_CACHE = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";

// LP 側の URL。HTML の中身を変えたら lastmod も更新する。
// 構造化データ（WebPage）の dateModified・フッターの「最終更新」と同じ日にする（tests/blog.test.cjs が突き合わせる）
const STATIC_URLS = [
  { loc: `${SITE_ORIGIN}/`, file: "index.html", lastmod: "2026-12-13", screens: ["flow-bulletin", "flow-task", "flow-gallery-pc"] },
  { loc: `${SITE_ORIGIN}/nippo-app`, file: "nippo-app.html", lastmod: "2026-12-28", screens: ["composer", "reply"] },
  { loc: `${SITE_ORIGIN}/shanai-sns`, file: "shanai-sns.html", lastmod: "2026-12-13", screens: ["timeline", "flow-gallery"] },
  { loc: `${SITE_ORIGIN}/line-works-chatwork-hikaku`, file: "line-works-chatwork-hikaku.html", lastmod: "2026-12-31", screens: ["timeline"] },
  { loc: `${SITE_ORIGIN}/movie`, file: "movie.html", lastmod: "2026-12-13", video: true },
  { loc: `${SITE_ORIGIN}/kanoe-case`, file: "kanoe-case.html", lastmod: "2026-12-13", screens: ["reply"] },
];

// 画像プロキシの id は Notion の API が返す形（小文字・ハイフンあり）にそろえる。記事・RSS・og:image もこの形で書いている
const IMAGE_ID_PATTERN = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
const IMAGE_WIDTH_VALUES = IMAGE_WIDTHS.map(String);

function canonicalImageId(id) {
  return id.toLowerCase().replace(/-/g, "").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(body);
}

function sendHtml(res, status, html, cache = HTML_CACHE) {
  send(res, status, html, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache });
}

function queryParam(req, name) {
  if (req.query && typeof req.query[name] === "string") return req.query[name];
  return new URL(req.url || "/", SITE_ORIGIN).searchParams.get(name) || "";
}

// 同じ名前が何回あっても、そのまま全部返す（?w=640&w=960 や ?w= を見分けるため）
function queryValues(req, name) {
  if (req.query && Object.prototype.hasOwnProperty.call(req.query, name)) {
    const value = req.query[name];
    return Array.isArray(value) ? value.map(String) : [String(value)];
  }
  return new URL(req.url || "/", SITE_ORIGIN).searchParams.getAll(name);
}

// /blog/:slug の rewrite は ?slug= で渡すが、念のためパスからも読む
function slugFromRequest(req) {
  const slug = queryParam(req, "slug");
  if (slug) return slug;
  const match = new URL(req.url || "/", SITE_ORIGIN).pathname.match(/^\/blog\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : "";
}

function sitemapEntry({ loc, lastmod, screens = [], video }) {
  const lines = ["  <url>", `    <loc>${escapeHtml(loc)}</loc>`];
  if (lastmod) lines.push(`    <lastmod>${escapeHtml(lastmod)}</lastmod>`);
  for (const screen of screens) {
    const src = `${SITE_ORIGIN}/assets/screens/glass-orange/${screen}.webp`;
    lines.push(`    <image:image><image:loc>${src}</image:loc></image:image>`);
  }
  // 動画を主に視聴する正規URLだけを登録する。秒指定の各章は movie.html の Clip で案内する。
  if (video) {
    lines.push(`    <video:video>
      <video:thumbnail_loc>${SITE_ORIGIN}/assets/movie/intro-3min-wide-20261206.jpg</video:thumbnail_loc>
      <video:title>3分でわかる報告革命</video:title>
      <video:description>業務連絡アプリ「報告革命」の掲示板で確認した人を見る方法、タスクの完了通知、引き継ぎ、写真つきの日報を実際の画面で紹介します。</video:description>
      <video:content_loc>${SITE_ORIGIN}/assets/movie/intro-3min-wide-20261206.mp4</video:content_loc>
      <video:duration>180</video:duration>
      <video:publication_date>2026-12-06T10:00:00+09:00</video:publication_date>
    </video:video>`);
  }
  lines.push("  </url>");
  return lines.join("\n");
}

// resizeImage：縮小版（?w=）を作る関数（api/notion-image.js が image-resize.js の resizeToWebp を渡す）。
// 渡さないとき・null を返したときは、元の画像をそのまま返す
function createHandlers(getStore, { resizeImage = null } = {}) {
  async function loadPosts(withImages = false) {
    const store = getStore();
    if (!store) return { store: null, posts: [], unavailable: false };
    try {
      return { store, posts: await store.listPosts({ withImages }), unavailable: false };
    } catch (error) {
      console.error("[blog] Notion から記事一覧を読めませんでした", error);
      return { store, posts: [], unavailable: true };
    }
  }

  // 直近の正常値もない障害時に、空の一覧・サイトマップ・RSS を正常な内容として保存させない。
  function retryLater(res, html) {
    res.setHeader("Retry-After", "300");
    if (html) return sendHtml(res, 503, html, "no-store");
    send(res, 503, "Service Unavailable", { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  }

  async function list(req, res) {
    const { posts, unavailable } = await loadPosts(true);
    const html = renderListPage({ posts, category: queryParam(req, "category"), unavailable });
    if (unavailable) return retryLater(res, html);
    sendHtml(res, 200, html);
  }

  function notFound(res) {
    sendHtml(
      res,
      404,
      renderMessagePage({ title: "記事が見つかりませんでした", message: "URLが変わったか、記事が公開を終了した可能性があります。ブログの記事一覧からお探しください。" }),
      SHORT_CACHE,
    );
  }

  async function article(req, res) {
    const slug = slugFromRequest(req);
    const { store, posts, unavailable } = await loadPosts();
    if (unavailable) {
      return retryLater(res, renderMessagePage({ title: "記事を表示できません", message: "ただいま記事を読み込めません。時間をおいて、もう一度お試しください。" }));
    }
    const entry = posts.find((item) => item.slug === slug);
    if (!store || !entry) {
      notFound(res);
      return;
    }
    try {
      const { post, blocks } = await store.getPost(entry);
      const related = await store.withThumbnails(relatedPosts(post, posts));
      // アイキャッチに本文の最初の画像を使ったときは、本文では重ねて出さない
      const firstImage = blocks.find((block) => block.type === "image");
      const skipImageId = firstImage && post.thumbnailUrl === imageProxyUrl(firstImage.id) ? firstImage.id : "";
      const { html, headings } = blocksToHtml(blocks, { skipImageId });
      sendHtml(res, 200, renderArticlePage({ post, html, headings, related }));
    } catch (error) {
      console.error("[blog] Notion から記事本文を読めませんでした", error);
      return retryLater(res, renderMessagePage({ title: "記事を表示できません", message: "ただいま記事を読み込めません。時間をおいて、もう一度お試しください。" }));
    }
  }

  async function image(req, res) {
    // id も w と同じく1つだけ（?id=…&id=… は 404）
    const ids = queryValues(req, "id");
    const id = ids.length === 1 ? ids[0] : "";
    const widths = queryValues(req, "w");
    const store = getStore();
    if (!store || !IMAGE_ID_PATTERN.test(id)) {
      send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
      return;
    }
    // 幅は決めた3つを、その書き方（640 など）でだけ受け付ける。0640・640.0・6.4e2・0x280・空・2つ以上は 400
    // （書き方を変えるたびに CDN のキャッシュが外れて、毎回変換されないように）
    if (widths.length > 1 || (widths.length === 1 && !IMAGE_WIDTH_VALUES.includes(widths[0]))) {
      send(res, 400, "Bad request", { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": SHORT_CACHE });
      return;
    }
    const widthParam = widths[0] || "";
    // id の書き方（大文字・ハイフンなし）も1つにそろえる。違う書き方は正しい形へ 308
    const canonicalId = canonicalImageId(id);
    if (id !== canonicalId) {
      send(res, 308, "", {
        Location: `${imageProxyUrl(canonicalId)}${widthParam ? `&w=${widthParam}` : ""}`,
        "Cache-Control": IMAGE_CACHE,
      });
      return;
    }
    try {
      const url = await store.getImageUrl(id);
      const response = url ? await fetch(url) : null;
      const type = response ? (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() : "";
      if (!response || !response.ok || !type.startsWith("image/")) {
        send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": SHORT_CACHE });
        return;
      }
      const body = Buffer.from(await response.arrayBuffer());
      const resized = widthParam && resizeImage ? await resizeImage(body, type, Number(widthParam)) : null;
      if (resized) {
        send(res, 200, resized, { "Content-Type": "image/webp", "Cache-Control": IMAGE_CACHE });
        return;
      }
      send(res, 200, body, { "Content-Type": type, "Cache-Control": IMAGE_CACHE });
    } catch (error) {
      console.error("[blog] Notion の画像を取得できませんでした", error);
      send(res, 502, "Bad gateway", { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    }
  }

  async function sitemap(req, res) {
    const { posts, unavailable } = await loadPosts();
    if (unavailable) return retryLater(res);
    const urls = [...STATIC_URLS];
    if (posts.length) {
      const latest = posts.map((post) => isoDay(post.updatedAt)).sort().pop();
      urls.push({ loc: `${SITE_ORIGIN}/blog`, lastmod: latest });
      for (const post of posts) {
        urls.push({ loc: `${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`, lastmod: isoDay(post.updatedAt) });
      }
    }
    const body = urls.map(sitemapEntry).join("\n");
    send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">
${body}
</urlset>
`, {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": HTML_CACHE,
    });
  }

  async function feed(req, res) {
    const { posts, unavailable } = await loadPosts();
    if (unavailable) return retryLater(res);
    const feedUrl = `${SITE_ORIGIN}/blog/feed.xml`;
    // 最後に記事が更新された日時（記事が無いときは出さない）
    const lastBuild = posts.map((post) => Date.parse(post.updatedAt)).filter((time) => !Number.isNaN(time)).sort((a, b) => b - a)[0];
    const items = posts
      .slice(0, 20)
      .map(
        (post) => `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}</link>
      <guid isPermaLink="true">${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}</guid>
      <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>
      <description>${escapeHtml(post.summary)}</description>
    </item>`,
      )
      .join("\n");
    send(
      res,
      200,
      `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${BLOG_NAME}</title>
    <link>${SITE_ORIGIN}/blog</link>
    <atom:link href="${feedUrl}" rel="self" type="application/rss+xml" />
    <description>${escapeHtml(BLOG_DESCRIPTION)}</description>
    <language>ja</language>
${lastBuild ? `    <lastBuildDate>${new Date(lastBuild).toUTCString()}</lastBuildDate>\n` : ""}${items}
  </channel>
</rss>
`,
      { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": HTML_CACHE },
    );
  }

  return { list, article, image, sitemap, feed };
}

module.exports = { STATIC_URLS, createHandlers };
