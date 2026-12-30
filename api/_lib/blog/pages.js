"use strict";

// ブログ一覧・記事・404 のページ HTML。ヘッダーとフッターは LP と同じ見た目にする。
const { SITE_ORIGIN, escapeHtml } = require("./blocks");
const { imageSrcset } = require("./notion");

const LINE_URL = "https://lin.ee/RuumZrp";
// 主な行動「無料ではじめる」。アプリのセルフ登録（フリープランの会社ができる）。LINE はフッターの「お問い合わせ」だけ
// （相談をすすめるリンクは置かない。2026-12-06 オーナー「無料なので」）
const SIGNUP_URL = "https://app.hokokukakumei.com/signup";
const BLOG_NAME = "報告革命ブログ";
// Google アナリティクス（GA4）の測定ID。LP（index.html）と同じもの。
const GA_ID = "G-C5X5KD0WKV";
const BLOG_DESCRIPTION = "店舗・現場をもつ経営者のための、報告・日報・情報共有のヒント。スタッフからの報告が自然に集まる仕組みづくりを、現場目線で紹介します。";
// 記事に画像が無いときのシェア用の画像（トップページの og:image と同じ）
const DEFAULT_IMAGE = `${SITE_ORIGIN}/assets/og-image-20261205.png`;
const DEFAULT_IMAGE_ALT = "報告革命 まだ確認していない人が名前で分かる フリープラン0円・人数の制限なし";
// 料金・数字をいつの時点で書いたか（LP のフッターの「最終更新」と同じ月）。記事の日付と紛れないよう、ブログでは日付を出さない
const FACTS_AS_OF = "料金・数字は2026年12月時点です。";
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
  // 特定商取引法に基づく表記（https://app.hokokukakumei.com/legal/tokushoho）の所在地
  address: {
    "@type": "PostalAddress",
    postalCode: "140-0014",
    addressRegion: "東京都",
    addressLocality: "品川区",
    streetAddress: "大井3-18-18 REX Oimachi 1F",
    addressCountry: "JP",
  },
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

// Notion の画像は縮小版（WebP）を srcset で出す（外の画像は src だけ）
function responsiveAttrs(url, sizes) {
  const srcset = imageSrcset(url);
  return srcset ? ` srcset="${escapeHtml(srcset)}" sizes="${sizes}"` : "";
}

// 一覧のカード（スマホ1列・640px〜2列・1024px〜3列）とアイキャッチ（記事の幅 800px まで）の表示幅
const CARD_SIZES = "(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw";
const EYECATCH_SIZES = "(min-width: 840px) 800px, 100vw";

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
  // 用途別ページ（nippo-app.html・shanai-sns.html）の上部メニューと同じ並び
  const nav = [
    ["/", "報告革命とは"],
    ["/nippo-app", "日報アプリ"],
    ["/shanai-sns", "社内SNS"],
    ["/#price", "料金"],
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
          <a href="/line-works-chatwork-hikaku">無料プランの比較</a>
          <a href="/movie">使い方動画</a>
          <a href="/kanoe-case">カノエの導入事例</a>
          <a href="/blog">ブログ</a>
          <a href="https://app.hokokukakumei.com/legal/terms" target="_blank" rel="noopener">利用規約</a>
          <a href="https://app.hokokukakumei.com/legal/privacy" target="_blank" rel="noopener">プライバシーポリシー</a>
          <a href="https://app.hokokukakumei.com/legal/tokushoho" target="_blank" rel="noopener">特定商取引法に基づく表記</a>
          <a href="https://app.hokokukakumei.com/login">ログイン</a>
          <a href="${LINE_URL}" target="_blank" rel="noopener" data-line-cta="footer">お問い合わせ（LINE）</a>
        </nav>
        <p class="copyright">© KANOE Inc.</p>
        <div class="footer-legal">
          <p>${FACTS_AS_OF}</p>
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
  const ogImageAlt = ogImage === DEFAULT_IMAGE ? DEFAULT_IMAGE_ALT : "";
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${gaTag()}
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="${robots}" />
    <meta name="theme-color" content="#ffffff" />
    ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ""}
    <link rel="icon" href="/favicon.ico" sizes="48x48" />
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
    ${ogImageAlt ? `<meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}" />` : ""}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImage)}" />
    ${ogImageAlt ? `<meta name="twitter:image:alt" content="${escapeHtml(ogImageAlt)}" />` : ""}
    ${schema ? jsonLd(schema) : ""}
    <script>document.documentElement.classList.add("js");</script>
    <link rel="stylesheet" href="/styles.css" />
    <link rel="stylesheet" href="/blog.css" />
    <script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
    <script src="/_vercel/insights/script.js" defer></script>
    <script src="/meta-pixel.js" defer></script>
    <script src="/signup-source.js" defer></script>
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

// 一覧の先頭のカードは画面の最初に見える（LCP）ので、遅延読み込みにせず先に読む
function thumbnail(post, className, { eager = false } = {}) {
  if (!post.thumbnailUrl) {
    return `<div class="${className} is-empty" aria-hidden="true"><img src="/assets/app-icon-20261204.webp" alt="" width="64" height="64" loading="lazy" /></div>`;
  }
  const loading = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  return `<div class="${className}"><img src="${escapeHtml(post.thumbnailUrl)}"${responsiveAttrs(post.thumbnailUrl, CARD_SIZES)} alt="" width="1600" height="900" ${loading} decoding="async" /></div>`;
}

function postCard(post, headingTag, options) {
  const category = post.categories[0];
  return `<li class="post-card">
          <a href="/blog/${encodeURIComponent(post.slug)}">
            ${thumbnail(post, "post-card-thumb", options)}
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
// 用途別ページの無いカテゴリ（社長・店長向けの management など）は、トップページの「使う人ごとに楽になる場面」へ
const TOP_USECASE_LINK = ["/#benefits", "社長・店長の仕事がどう楽になるかを見る"];

// 検索している課題に近い実例がある記事は、該当する場面まで直接案内する。
const TOPICS = [
  {
    slugs: ["nippo-comment", "tenpo-nippo-template", "nippo-kakanai", "nippo-kakikata", "sagyou-houkokusho", "seisou-houkokusho"],
    title: "写真つきの日報に、スマホからひと言",
    text: "報告革命なら、日報のひな形を会社で用意できます。スタッフが写真を添えて投稿すると、店長はその日報にコメントやスタンプを返せます。",
    link: ["/nippo-app#comment-example", "清掃現場の作業日報と店長の返信例を見る"],
    inline: {
      title: "日報のひな形を、スタッフのスマホへ",
      text: "会社で決めた項目が、投稿画面に最初から入ります。スタッフは書き足して写真を付けるだけ。店長の返事も、スマホからひと言で済みます。",
      image: ["/assets/blog/inline-report-20261228.webp", 780, 620, "日報のひな形に書き込み、写真を添付している報告革命の投稿画面"],
      link: ["/nippo-app", "無料の日報アプリの使い方を見る"],
    },
  },
  {
    slugs: ["line-group-shigoto-rule", "line-kidoku-dare", "line-gyomu-renraku-ikou", "line-gyomu-riyou", "shuchi-tettei", "shanai-sns", "shiji-tsutawaranai", "dentatsu-miss", "kinkyu-renrakumou"],
    title: "お知らせを確認した人が名前で分かります",
    text: "報告革命の掲示板では「確認しました」を押した人と、まだの人が名前で並びます。担当者がいる仕事はタスクで頼むと、完了時に通知が届きます。",
    link: ["/shanai-sns#notice-example", "シフト制の店舗で掲示板とタスクを使い分ける例を見る"],
    inline: {
      title: "仕事のお知らせなら、「まだの人」が名前でわかります",
      text: "報告革命の掲示板では、「確認しました」を押した人と、まだの人が名前で並びます。声をかける相手は、まだの人だけで済みます。",
      image: ["/assets/blog/inline-notice-20261228.webp", 722, 332, "お知らせを確認した3人と、まだの2人が名前で並んでいる報告革命の掲示板の画面"],
      link: ["/#feature-bulletin", "掲示板の使い方を見る"],
    },
  },
  {
    slugs: ["hikitsugi", "moushiokuri-note", "joho-kyoyu", "gyomu-manual", "knowhow-kyoyu", "shashin-kyoyu"],
    title: "次のシフトに残す連絡を、ひとつの場所へ",
    text: "報告革命では、次の担当者に頼みたいことは引き継ぎボードに、繰り返し使う手順は写真や動画つきでノウハウに残せます。",
    link: ["/movie?t=59", "引き継ぎとノウハウの使い方を動画で見る（59秒から）"],
    inline: {
      title: "手順も引き継ぎも、トークに流れない場所へ",
      text: "報告革命では、繰り返し使う手順は写真や動画つきでノウハウに、次の担当者への連絡は引き継ぎボードに残せます。",
      image: ["/assets/blog/inline-knowledge-20261228.webp", 732, 768, "作業の手順が動画つきで残っている報告革命のノウハウの画面"],
      link: ["/#feature-handover", "引き継ぎボードの使い方を見る"],
    },
  },
];

// 記事の途中の案内（悩みに合う画面と「無料ではじめる」）は、最初の章を読み終えた所（2つ目の h2 の前）に置く。
// 答えが導入の太字で終わっている記事だけ、導入のすぐ後（1つ目の h2 の前）に置く。
const INLINE_AFTER_INTRO = new Set(["line-kidoku-dare"]);

function topicFor(post) {
  return TOPICS.find((topic) => topic.slugs.includes(post?.slug));
}

function usecaseLink(post) {
  if (!post) return null;
  for (const category of post.categories || []) {
    if (USECASE_LINKS[category.slug]) return USECASE_LINKS[category.slug];
  }
  return TOP_USECASE_LINK;
}

function ctaBox(post) {
  const topic = topicFor(post);
  const usecase = topic?.link || usecaseLink(post);
  return `<aside class="post-cta" data-final-cta aria-labelledby="post-cta-title">
        <p class="post-cta-kicker">報告革命のフリープランは0円・人数制限なし</p>
        <p class="post-cta-title" id="post-cta-title">${topic?.title || "仕事のやりとり、いつまでLINEで？"}</p>
        <p class="post-cta-text">${topic?.text || "報告革命は、グループLINEから仕事の連絡を移せるアプリです。報告・お知らせ・お願いがトークに流れず残り、スタッフは自分のスマホで使えます。"}</p>
        <div class="post-cta-actions">
          <a class="btn btn-cta btn-lg" href="${SIGNUP_URL}" data-cta="blog">
            ${ctaIcon()}無料ではじめる${arrowIcon()}
          </a>
          <a class="post-cta-link" href="/">グループLINEの次に使う業務連絡アプリ『報告革命』を見る</a>${usecase ? `
          <a class="post-cta-link" href="${usecase[0]}">${usecase[1]}</a>` : ""}
        </div>
      </aside>`;
}

function inlineCta(post) {
  const inline = topicFor(post)?.inline;
  if (!inline) return "";
  const [src, width, height, alt] = inline.image;
  return `<aside class="post-inline" aria-labelledby="post-inline-title">
            <img src="${src}" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async" />
            <div class="post-inline-copy">
              <p class="post-inline-title" id="post-inline-title">${inline.title}</p>
              <p class="post-inline-text">${inline.text}</p>
              <a class="btn btn-cta" href="${SIGNUP_URL}" data-cta="blog-inline">${ctaIcon()}無料ではじめる</a>
              <p class="post-inline-note">0円・人数制限なし・カードの登録なし</p>
              <p class="post-inline-more"><a href="${inline.link[0]}">${inline.link[1]}</a></p>
            </div>
          </aside>`;
}

// 章が2つ以下の短い記事には入れない（記事末の案内とすぐ続いてしまうため）
function withInlineCta(post, html, headings) {
  const box = inlineCta(post);
  if (!box || headings.length < 3) return html;
  const before = `<h2 id="${headings[INLINE_AFTER_INTRO.has(post.slug) ? 0 : 1].id}">`;
  return html.replace(before, () => box + before);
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

// 記事末の著者欄。編集部の記事は、だれが書いているか（株式会社カノエ・現場で使っている）を添える
function authorBox(post) {
  const isOrganization = post.authorName.includes("編集部");
  const note = isOrganization ? "（株式会社カノエ。ハウスクリーニングの現場の報告・連絡を報告革命で回しています）" : "（株式会社カノエ）";
  return `<aside class="post-author" aria-labelledby="post-author-title">
            <img src="/assets/app-icon-20261204.webp" alt="" width="56" height="56" loading="lazy" />
            <div>
              <p class="post-author-label" id="post-author-title">この記事を書いた人</p>
              <p class="post-author-name"><b>${escapeHtml(post.authorName)}</b>${note}</p>
              <p class="post-author-link"><a href="/kanoe-case">カノエの現場で日報をどう使っているか</a></p>
              <p class="post-author-link"><a href="/#company">報告革命を作っている会社について</a></p>
            </div>
          </aside>`;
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
    ? `<ul class="post-grid">${visible.map((post, index) => postCard(post, "h2", { eager: index === 0 })).join("")}</ul>`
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
        blogPost: visible.slice(0, 20).map((post) => ({
          "@type": "BlogPosting",
          headline: post.title,
          url: `${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`,
          datePublished: post.publishedAt,
        })),
      },
      breadcrumbSchema(crumbs),
    ],
  };

  return layout({
    title: active ? `${active.name}の記事一覧｜${BLOG_NAME}` : `${BLOG_NAME}｜店舗・現場の報告・日報・情報共有のヒント`,
    description: BLOG_DESCRIPTION,
    // カテゴリで絞った一覧は noindex。canonical を出すと「別ページの重複」と「索引しない」が食い違うので出さない
    canonical: filtered ? undefined : `${SITE_ORIGIN}/blog`,
    robots: filtered || unavailable || !posts.length ? "noindex, follow" : undefined,
    schema,
    current: "/blog",
    body,
  });
}

function relatedPosts(post, posts) {
  const slugs = new Set(post.categories.map((item) => item.slug));
  const others = posts.filter((item) => item.slug !== post.slug);
  // 公開済み記事だけから、同じ課題 → 同じカテゴリ → 新着の順に選ぶ。
  const topic = topicFor(post);
  const sameTopic = others.filter((item) => topic && topicFor(item) === topic);
  const sameCategory = others.filter((item) => item.categories.some((category) => slugs.has(category.slug)));
  return [...new Set([...sameTopic, ...sameCategory, ...others])].slice(0, 3);
}

function renderArticlePage({ post, html, headings, related }) {
  const canonical = `${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`;
  const crumbs = [HOME_CRUMB, ["/blog", "ブログ"], [`/blog/${encodeURIComponent(post.slug)}`, post.title]];
  const published = formatDate(post.publishedAt);
  const updated = isoDay(post.updatedAt) > isoDay(post.publishedAt) ? formatDate(post.updatedAt) : "";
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
          ${post.thumbnailUrl ? `<figure class="${post.thumbnailFromBody ? "post-eyecatch post-eyecatch-whole" : "post-eyecatch"}"><img src="${escapeHtml(post.thumbnailUrl)}"${responsiveAttrs(post.thumbnailUrl, EYECATCH_SIZES)} alt="${escapeHtml(post.thumbnailCaption || post.title)}" width="1600" height="900" fetchpriority="high" decoding="async" /></figure>` : ""}
          ${toc}
          <div class="post-body">${withInlineCta(post, html, headings)}</div>
          ${authorBox(post)}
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
        // 著者は記事末の著者欄と同じ。作っている会社（トップページの #company）へつなぐ
        author: isOrganization
          ? { "@type": "Organization", name: post.authorName, url: `${SITE_ORIGIN}/#company`, parentOrganization: { "@id": ORGANIZATION["@id"] } }
          : { "@type": "Person", name: post.authorName, url: `${SITE_ORIGIN}/#company`, worksFor: { "@id": ORGANIZATION["@id"] } },
        publisher: { "@id": ORGANIZATION["@id"] },
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        isPartOf: { "@id": `${SITE_ORIGIN}/blog#blog` },
      },
      breadcrumbSchema(crumbs),
    ],
  };

  return layout({
    // 記事の題名は長いので、末尾はサービス名だけにする（一覧ページは「報告革命ブログ」のまま）
    title: `${post.title}｜報告革命`,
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

module.exports = {
  BLOG_DESCRIPTION,
  BLOG_NAME,
  DEFAULT_IMAGE,
  formatDate,
  isoDay,
  relatedPosts,
  renderArticlePage,
  renderListPage,
  renderMessagePage,
};
