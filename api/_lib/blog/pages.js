"use strict";

// ブログ一覧・記事・404 のページ HTML。ヘッダーとフッターは LP と同じ見た目にする。
const { SITE_ORIGIN, escapeHtml } = require("./blocks");

const LINE_URL = "https://lin.ee/RuumZrp";
// 主な行動「無料ではじめる」。アプリのセルフ登録（フリープランの会社ができる）。LINE は2つ目の窓口として文字のリンクにする
const SIGNUP_URL = "https://app.hokokukakumei.com/signup";
const BLOG_NAME = "報告革命ブログ";
// Google アナリティクス（GA4）の測定ID。LP（index.html）と同じもの。
const GA_ID = "G-C5X5KD0WKV";
const BLOG_DESCRIPTION = "店舗・現場をもつ経営者のための、報告・日報・情報共有のヒント。スタッフからの報告が自然に集まる仕組みづくりを、現場目線で紹介します。";
const DEFAULT_IMAGE = `${SITE_ORIGIN}/assets/og-image.png`;
// 運営会社。LP（index.html）の構造化データと同じ @id なので、名前・URL・ロゴも LP とそろえる
// （食い違うと、Google がどちらを運営会社の情報とみなすか定まらない）。
const ORGANIZATION = {
  "@type": "Organization",
  "@id": `${SITE_ORIGIN}/#organization`,
  name: "株式会社カノエ",
  alternateName: "KANOE Inc.",
  url: "https://www.kanoebiz.com/",
  logo: { "@type": "ImageObject", url: `${SITE_ORIGIN}/assets/apple-touch-icon.png`, width: 180, height: 180 },
  sameAs: ["https://www.kanoebiz.com/"],
};
// パンくずの先頭（トップページ）は「ホーム」ではなくサービス名にする。
// 記事から LP へのリンクの文字と、検索結果のパンくず表示がサービス名になる。
const HOME_CRUMB = ["/", "報告革命"];

const dateFormat = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric" });
const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" });

function formatDate(iso) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : dateFormat.format(time);
}

function isoDay(iso) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : dayKey.format(time);
}

function absoluteUrl(url) {
  if (!url) return DEFAULT_IMAGE;
  return /^https?:\/\//.test(url) ? url : `${SITE_ORIGIN}${url}`;
}

// 「｜」は文節区切り（auto-phrase）の切れ目にならないので、直後で改行できるようにする
function titleHtml(title) {
  return escapeHtml(title).replace(/｜/g, "｜<wbr>");
}

function jsonLd(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

function ctaIcon() {
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><use href="#i-cta" /></svg>';
}

function arrowIcon() {
  return '<svg class="icon-arrow" aria-hidden="true" viewBox="0 0 24 24"><use href="#i-arrow" /></svg>';
}

function header(current) {
  const nav = [
    // LP の作り直し（2026-12-04、0円版）の区切りの id に合わせる
    ["/#features", "機能"],
    ["/#price", "料金"],
    ["/#cases", "活用例"],
    ["/#steps", "はじめ方"],
    ["/#faq", "よくある質問"],
    ["/blog", "ブログ"],
  ]
    .map(([href, label]) => `<a href="${href}"${current === href ? ' aria-current="page"' : ""}>${label}</a>`)
    .join("");
  return `<a class="skip-link" href="#main">本文へ移動する</a>
    <header class="site-header" data-header>
      <div class="container header-inner">
        <a class="brand" href="/" aria-label="報告革命 トップへ">
          <img src="/assets/app-icon-20261204.webp" alt="" width="36" height="36" />
          <span>報告革命</span>
        </a>
        <nav class="header-nav" aria-label="サイト内">${nav}</nav>
        <a class="btn btn-cta btn-sm" href="${SIGNUP_URL}" data-cta="header">
          ${ctaIcon()}<span>無料ではじめる</span>
        </a>
      </div>
    </header>`;
}

function footer() {
  return `<footer class="site-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          <a class="brand" href="/">
            <img src="/assets/app-icon-20261204.webp" alt="" width="32" height="32" loading="lazy" />
            <span>報告革命</span>
          </a>
          <p>運営：<a href="https://www.kanoebiz.com/" target="_blank" rel="noopener">株式会社カノエ</a></p>
        </div>
        <nav class="footer-nav" aria-label="サイト情報">
          <a href="/nippo-app">日報アプリとして</a>
          <a href="/shanai-sns">社内SNSとして</a>
          <a href="/blog">ブログ</a>
          <a href="https://app.hokokukakumei.com/legal/terms" target="_blank" rel="noopener">利用規約</a>
          <a href="https://app.hokokukakumei.com/legal/privacy" target="_blank" rel="noopener">プライバシーポリシー</a>
          <a href="https://app.hokokukakumei.com/legal/tokushoho" target="_blank" rel="noopener">特定商取引法に基づく表記</a>
          <a href="https://app.hokokukakumei.com/login">ログイン</a>
          <a href="${LINE_URL}" target="_blank" rel="noopener" data-line-cta="footer">お問い合わせ（LINE）</a>
        </nav>
        <p class="copyright">© KANOE Inc.</p>
        <div class="footer-legal">
          <p>LINEはLINEヤフー株式会社の商標または登録商標です。そのほか、記載の会社名・製品名・サービス名は、各社の商標または登録商標です。</p>
          <p>このサイトは広告の効果を測るため、Meta Platforms, Inc. の計測タグ（Metaピクセル）を使い、見たページやボタンの操作の情報をMetaへ送っています。詳しくは<a href="https://www.facebook.com/privacy/policy/" target="_blank" rel="noopener">Metaのプライバシーポリシー</a>をご覧ください。</p>
        </div>
      </div>
    </footer>
    <div class="mobile-cta" data-mobile-cta>
      <a class="btn btn-cta" href="${SIGNUP_URL}" data-cta="sticky">${ctaIcon()}無料ではじめる</a>
    </div>
    <svg class="sprite" aria-hidden="true" focusable="false">
      <symbol id="i-cta" viewBox="0 0 24 24">
        <circle cx="10" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2.2" />
        <path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M3 20.5a7 7 0 0 1 14 0M19.5 8v6M16.5 11h6" />
      </symbol>
      <symbol id="i-chat" viewBox="0 0 24 24">
        <path fill="currentColor" d="M12 3.2c-5.5 0-10 3.6-10 8 0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5 1.1-.4 5.9-3.4 8-5.9 1.4-1.6 2-3.2 2-4.9 0-4.4-4.5-8-10-8Z" />
      </symbol>
      <symbol id="i-arrow" viewBox="0 0 24 24">
        <path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6 6 6-6 6" />
      </symbol>
    </svg>`;
}

// 本番のドメインだけで送る（ローカル・プレビューの閲覧を混ぜない）。LP の index.html と同じ書き方。
function gaTag() {
  return `<script>
      window.dataLayer = window.dataLayer || [];
      function gtag() { window.dataLayer.push(arguments); }
      if (location.hostname === "hokokukakumei.com") {
        var gaScript = document.createElement("script");
        gaScript.async = true;
        gaScript.src = "https://www.googletagmanager.com/gtag/js?id=${GA_ID}";
        document.head.appendChild(gaScript);
        gtag("js", new Date());
        gtag("config", "${GA_ID}");
      }
    </script>`;
}

function layout({ title, description, canonical, robots = "index, follow, max-image-preview:large", ogType = "website", image, schema, current, body }) {
  const ogImage = absoluteUrl(image);
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${gaTag()}
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="${robots}" />
    <meta name="theme-color" content="#f15a19" />
    ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ""}
    <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
    <link rel="alternate" type="application/rss+xml" title="${BLOG_NAME}" href="/blog/feed.xml" />
    <meta property="og:locale" content="ja_JP" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="報告革命" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    ${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}" />` : ""}
    <meta property="og:image" content="${escapeHtml(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
    ${schema ? jsonLd(schema) : ""}
    <script>document.documentElement.classList.add("js");</script>
    <link rel="stylesheet" href="/styles.css" />
    <link rel="stylesheet" href="/blog.css" />
    <script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
    <script src="/_vercel/insights/script.js" defer></script>
    <script src="/meta-pixel.js" defer></script>
    <script src="/script.js" defer></script>
  </head>
  <body class="blog-page">
    ${header(current)}
    ${body}
    ${footer()}
  </body>
</html>
`;
}

function categoryHref(slug) {
  return `/blog?category=${encodeURIComponent(slug)}`;
}

function thumbnail(post, className) {
  if (!post.thumbnailUrl) {
    return `<div class="${className} is-empty" aria-hidden="true"><img src="/assets/app-icon-20261204.webp" alt="" width="64" height="64" loading="lazy" /></div>`;
  }
  return `<div class="${className}"><img src="${escapeHtml(post.thumbnailUrl)}" alt="" loading="lazy" decoding="async" /></div>`;
}

function postCard(post, headingTag) {
  const category = post.categories[0];
  return `<li class="post-card">
          <a href="/blog/${encodeURIComponent(post.slug)}">
            ${thumbnail(post, "post-card-thumb")}
            <div class="post-card-body">
              ${category ? `<p class="post-card-cat">${escapeHtml(category.name)}</p>` : ""}
              <${headingTag} class="post-card-title">${titleHtml(post.title)}</${headingTag}>
              ${post.summary ? `<p class="post-card-summary">${escapeHtml(post.summary)}</p>` : ""}
              <time datetime="${escapeHtml(post.publishedAt)}">${formatDate(post.publishedAt)}</time>
            </div>
          </a>
        </li>`;
}

// 記事のカテゴリに合う用途別ページ。日報・報告の記事は日報アプリ、情報共有ツールの記事は社内SNSのページへ案内する
const USECASE_LINKS = {
  report: ["/nippo-app", "日報アプリとしての使い方を見る"],
  tools: ["/shanai-sns", "社内SNSとしての使い方を見る"],
};

function usecaseLink(post) {
  for (const category of (post && post.categories) || []) {
    if (USECASE_LINKS[category.slug]) return USECASE_LINKS[category.slug];
  }
  return null;
}

function ctaBox(post) {
  const usecase = usecaseLink(post);
  return `<aside class="post-cta" data-final-cta aria-labelledby="post-cta-title">
        <p class="post-cta-kicker">グループLINEで仕事を回している会社へ</p>
        <p class="post-cta-title" id="post-cta-title">仕事のやりとり、いつまでLINEで？</p>
        <p class="post-cta-text">報告革命は、グループLINEを卒業するための仕事専用アプリです。報告・お知らせ・お願いがトークに流れず残り、パソコンを持たないスタッフも自分のスマホで使えます。フリープランなら0円で、人数の制限なく使えます。</p>
        <div class="post-cta-actions">
          <a class="btn btn-cta btn-lg" href="${SIGNUP_URL}" data-cta="blog">
            ${ctaIcon()}無料ではじめる${arrowIcon()}
          </a>
          <a class="post-cta-link" href="${LINE_URL}" target="_blank" rel="noopener" data-line-cta="blog">LINEで画面の説明を聞く</a>
          <a class="post-cta-link" href="/">報告革命について詳しく見る</a>${usecase ? `
          <a class="post-cta-link" href="${usecase[0]}">${usecase[1]}</a>` : ""}
        </div>
      </aside>`;
}

function breadcrumb(items) {
  const list = items
    .map(([href, label], index) =>
      index === items.length - 1
        ? `<li aria-current="page">${escapeHtml(label)}</li>`
        : `<li><a href="${href}">${escapeHtml(label)}</a></li>`,
    )
    .join("");
  return `<nav class="breadcrumb" aria-label="パンくずリスト"><ol>${list}</ol></nav>`;
}

function breadcrumbSchema(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(([href, label], index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: label,
      item: `${SITE_ORIGIN}${href}`,
    })),
  };
}

function listCategories(posts) {
  const categories = new Map();
  for (const post of posts) {
    for (const category of post.categories) {
      if (!categories.has(category.slug)) categories.set(category.slug, category.name);
    }
  }
  return [...categories].map(([slug, name]) => ({ slug, name }));
}

function renderListPage({ posts, category = "", unavailable = false }) {
  const categories = listCategories(posts);
  const active = categories.find((item) => item.slug === category);
  const visible = active ? posts.filter((post) => post.categories.some((item) => item.slug === category)) : posts;
  const filtered = Boolean(category);
  const crumbs = [HOME_CRUMB, ["/blog", "ブログ"]];

  const filters = categories.length
    ? `<nav class="blog-cats" aria-label="カテゴリ">
            <a href="/blog"${filtered ? "" : ' aria-current="page"'}>すべて</a>
            ${categories
              .map((item) => `<a href="${categoryHref(item.slug)}"${item.slug === category ? ' aria-current="page"' : ""}>${escapeHtml(item.name)}</a>`)
              .join("")}
          </nav>`
    : "";

  const list = visible.length
    ? `<ul class="post-grid">${visible.map((post) => postCard(post, "h2")).join("")}</ul>`
    : `<p class="blog-empty">${unavailable ? "記事を読み込めませんでした。時間をおいて、もう一度お試しください。" : filtered ? "このカテゴリの記事はまだありません。" : "記事を準備しています。もうしばらくお待ちください。"}</p>`;

  const body = `<main id="main" class="blog-main">
      <section class="blog-hero" data-hero-cta>
        <div class="container">
          ${breadcrumb(crumbs)}
          <h1>${BLOG_NAME}${active ? `<span class="blog-hero-sub">${escapeHtml(active.name)}</span>` : ""}</h1>
          <p class="blog-lead">店舗・現場をもつ経営者のための、<span class="nw">報告・日報・情報共有のヒント。</span></p>
          ${filters}
        </div>
      </section>
      <section class="container blog-list" aria-label="記事一覧">
        ${list}
      </section>
      <div class="container blog-cta-wrap">${ctaBox()}</div>
    </main>`;

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      ORGANIZATION,
      {
        "@type": "Blog",
        "@id": `${SITE_ORIGIN}/blog#blog`,
        name: BLOG_NAME,
        description: BLOG_DESCRIPTION,
        url: `${SITE_ORIGIN}/blog`,
        inLanguage: "ja",
        isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        about: { "@id": `${SITE_ORIGIN}/#software` },
        publisher: { "@id": ORGANIZATION["@id"] },
        blogPost: posts.slice(0, 20).map((post) => ({
          "@type": "BlogPosting",
          headline: post.title,
          url: `${SITE_ORIGIN}/blog/${post.slug}`,
          datePublished: post.publishedAt,
        })),
      },
      breadcrumbSchema(crumbs),
    ],
  };

  return layout({
    title: active ? `${active.name}の記事一覧｜${BLOG_NAME}` : `${BLOG_NAME}｜店舗・現場の報告・日報・情報共有のヒント`,
    description: BLOG_DESCRIPTION,
    canonical: `${SITE_ORIGIN}/blog`,
    robots: filtered || unavailable || !posts.length ? "noindex, follow" : undefined,
    schema,
    current: "/blog",
    body,
  });
}

function relatedPosts(post, posts) {
  const slugs = new Set(post.categories.map((item) => item.slug));
  const others = posts.filter((item) => item.slug !== post.slug);
  const sameCategory = others.filter((item) => item.categories.some((category) => slugs.has(category.slug)));
  const rest = others.filter((item) => !sameCategory.includes(item));
  return [...sameCategory, ...rest].slice(0, 3);
}

function renderArticlePage({ post, html, headings, posts }) {
  const canonical = `${SITE_ORIGIN}/blog/${post.slug}`;
  const crumbs = [HOME_CRUMB, ["/blog", "ブログ"], [`/blog/${post.slug}`, post.title]];
  const published = formatDate(post.publishedAt);
  const updated = isoDay(post.updatedAt) > isoDay(post.publishedAt) ? formatDate(post.updatedAt) : "";
  const related = relatedPosts(post, posts);
  const isOrganization = post.authorName.includes("編集部");

  const toc =
    headings.length >= 2
      ? `<nav class="post-toc" aria-labelledby="post-toc-title">
            <p class="post-toc-title" id="post-toc-title">この記事の目次</p>
            <ol>${headings.map((item) => `<li><a href="#${item.id}">${escapeHtml(item.text)}</a></li>`).join("")}</ol>
          </nav>`
      : "";

  const body = `<main id="main" class="blog-main">
      <article class="post">
        <div class="container post-container">
          ${breadcrumb(crumbs)}
          <header class="post-header" data-hero-cta>
            ${
              post.categories.length
                ? `<ul class="post-cats">${post.categories.map((item) => `<li><a href="${categoryHref(item.slug)}">${escapeHtml(item.name)}</a></li>`).join("")}</ul>`
                : ""
            }
            <h1>${titleHtml(post.title)}</h1>
            <p class="post-meta">
              <span>公開日 <time datetime="${escapeHtml(post.publishedAt)}">${published}</time></span>
              ${updated ? `<span>更新日 <time datetime="${escapeHtml(post.updatedAt)}">${updated}</time></span>` : ""}
              <span>文：${escapeHtml(post.authorName)}</span>
            </p>
          </header>
          ${post.thumbnailUrl ? `<figure class="post-eyecatch"><img src="${escapeHtml(post.thumbnailUrl)}" alt="${escapeHtml(post.thumbnailCaption || post.title)}" fetchpriority="high" decoding="async" /></figure>` : ""}
          ${toc}
          <div class="post-body">${html}</div>
          ${ctaBox(post)}
        </div>
      </article>
      ${
        related.length
          ? `<section class="related" aria-labelledby="related-title">
        <div class="container">
          <h2 class="related-title" id="related-title">あわせて読みたい記事</h2>
          <ul class="post-grid">${related.map((item) => postCard(item, "h3")).join("")}</ul>
          <p class="related-back"><a href="/blog">ブログの記事一覧へ</a></p>
        </div>
      </section>`
          : ""
      }
    </main>`;

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      ORGANIZATION,
      {
        "@type": "BlogPosting",
        "@id": `${canonical}#article`,
        headline: post.title,
        description: post.summary,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        inLanguage: "ja",
        image: [absoluteUrl(post.thumbnailUrl)],
        author: isOrganization
          ? { "@type": "Organization", name: post.authorName, url: `${SITE_ORIGIN}/` }
          : { "@type": "Person", name: post.authorName },
        publisher: { "@id": ORGANIZATION["@id"] },
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        isPartOf: { "@id": `${SITE_ORIGIN}/blog#blog` },
      },
      breadcrumbSchema(crumbs),
    ],
  };

  return layout({
    title: `${post.title}｜${BLOG_NAME}`,
    description: post.summary || BLOG_DESCRIPTION,
    canonical,
    ogType: "article",
    image: post.thumbnailUrl,
    schema,
    body,
  });
}

function renderMessagePage({ title, message }) {
  const body = `<main id="main" class="blog-main">
      <section class="blog-hero blog-message" data-hero-cta>
        <div class="container">
          <h1>${escapeHtml(title)}</h1>
          <p class="blog-lead">${escapeHtml(message)}</p>
          <p class="blog-message-links"><a href="/blog">ブログの記事一覧へ</a><a href="/">報告革命のトップへ</a></p>
        </div>
      </section>
      <div class="container blog-cta-wrap">${ctaBox()}</div>
    </main>`;
  return layout({ title: `${title}｜${BLOG_NAME}`, description: message, robots: "noindex, follow", body });
}

module.exports = { BLOG_DESCRIPTION, BLOG_NAME, formatDate, isoDay, relatedPosts, renderArticlePage, renderListPage, renderMessagePage };
