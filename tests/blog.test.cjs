const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const { createBlogStore, isScheduledPostDue, latestBySlug, pageToPost } = require("../api/_lib/blog/notion");
const { blocksToHtml } = require("../api/_lib/blog/blocks");
const { STATIC_URLS, createHandlers } = require("../api/_lib/blog/handlers");
const { createImageResizer } = require("../api/_lib/blog/image-resize");

const NOW = Date.parse("2026-11-01T03:00:00Z");

function rt(text, extra = {}) {
  return [{ plain_text: text, annotations: {}, href: null, ...extra }];
}

function page({ id, title, slug, status = "published", publishedAt = "2026-10-01", summary = "", cats = [], names = [], author, thumb, edited }) {
  return {
    id,
    created_time: "2026-09-01T00:00:00.000Z",
    last_edited_time: edited || "2026-10-20T00:00:00.000Z",
    properties: {
      title: { type: "title", title: rt(title) },
      slug: { type: "rich_text", rich_text: rt(slug) },
      status: { type: "select", select: status ? { name: status } : null },
      published_at: { type: "date", date: publishedAt ? { start: publishedAt } : null },
      summary: { type: "rich_text", rich_text: rt(summary) },
      category_slug: { type: "multi_select", multi_select: cats.map((name) => ({ name })) },
      category_name: { type: "multi_select", multi_select: names.map((name) => ({ name })) },
      author_name: { type: "select", select: author ? { name: author } : null },
      thumbnail_url: { type: "url", url: thumb || null },
    },
  };
}

function block(id, type, value = {}, children) {
  return { id, type, has_children: Boolean(children), [type]: value, ...(children ? { children } : {}) };
}

const IMAGE_ID = "11111111-2222-3333-4444-555555555555";

function fakeClient({ pages, blocks = {}, images = {}, failQuery = false }) {
  const calls = { query: 0, children: 0 };
  return {
    calls,
    dataSources: {
      async query() {
        calls.query += 1;
        if (failQuery) throw new Error("notion down");
        const results = pages.filter((p) => ["published", "scheduled"].includes(p.properties.status.select && p.properties.status.select.name));
        return { results, has_more: false, next_cursor: null };
      },
    },
    blocks: {
      children: {
        async list({ block_id }) {
          calls.children += 1;
          return { results: (blocks[block_id] || []).map(({ children, ...rest }) => rest), has_more: false, next_cursor: null };
        },
      },
      async retrieve({ block_id }) {
        return images[block_id] || { type: "paragraph" };
      },
    },
  };
}

function samplePages() {
  return [
    page({ id: "p-a", title: "**日報が続かない理由**", slug: "**nippou-tsuzukanai** ", summary: "要約A", cats: ["report"], names: ["日報・報告の仕組み"], publishedAt: "2026-10-20" }),
    page({ id: "p-b", title: "LINEグループの限界", slug: "line-group", cats: ["tools"], names: ["情報共有ツールの選び方"], publishedAt: "2026-10-10", thumb: "https://example.com/b.jpg", author: "勅使河原　将" }),
    page({ id: "p-c", title: "下書きの記事", slug: "draft-post", status: "draft" }),
    page({ id: "p-d", title: "予約の記事", slug: "scheduled-post", status: "scheduled", publishedAt: "2026-12-01T09:00:00+09:00" }),
  ];
}

function sampleBlocks() {
  return {
    "p-a": [
      block("b1", "paragraph", { rich_text: rt("はじめに") }),
      block(IMAGE_ID, "image", { type: "file", file: { url: "https://files.example/a.png" }, caption: rt("要点まとめ") }),
      block("b2", "heading_2", { rich_text: rt("報告が集まらない理由") }),
      block("b3", "bulleted_list_item", { rich_text: rt("書く場所がない") }),
      block("b4", "heading_2", { rich_text: rt("仕組みで解決する") }),
    ],
  };
}

function makeStore(options = {}) {
  const client = fakeClient({ pages: samplePages(), blocks: sampleBlocks(), ...options });
  let time = NOW;
  const store = createBlogStore({ client, now: () => time });
  return { client, store, advance: (ms) => (time += ms) };
}

function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

// Notion API が返すリッチテキストと画像ブロックの形（本番の記事と同じ）
function notionRichText(content) {
  return [
    {
      type: "text",
      text: { content, link: null },
      annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
      plain_text: content,
      href: null,
    },
  ];
}

function notionImage(id, pageId, caption) {
  return {
    object: "block",
    id,
    parent: { type: "page_id", page_id: pageId },
    created_time: "2026-11-06T02:40:00.000Z",
    last_edited_time: "2026-11-06T02:40:00.000Z",
    has_children: false,
    archived: false,
    in_trash: false,
    type: "image",
    image: {
      caption,
      type: "file",
      file: { url: `https://prod-files-secure.s3.us-west-2.amazonaws.com/${id}.jpg?X-Amz-Expires=3600`, expiry_time: "2026-11-06T03:40:00.000Z" },
    },
  };
}

async function renderArticle(pages, blocks, slug) {
  const store = createBlogStore({ client: fakeClient({ pages, blocks }), now: () => NOW });
  const res = fakeRes();
  await createHandlers(() => store).article({ url: `/blog/${slug}`, query: { slug } }, res);
  assert.equal(res.statusCode, 200);
  return res.body;
}

function eyecatchOf(html) {
  return html.match(/<figure class="post-eyecatch[^"]*">.*?<\/figure>/)[0];
}

test("Notionのページを記事に変換し、太字記法や空欄を整える", () => {
  const post = pageToPost(samplePages()[0], NOW);
  assert.equal(post.title, "日報が続かない理由");
  assert.equal(post.slug, "nippou-tsuzukanai");
  assert.equal(post.status, "published");
  assert.equal(post.authorName, "報告革命 編集部");
  assert.deepEqual(post.categories, [{ slug: "report", name: "日報・報告の仕組み" }]);
  assert.equal(pageToPost(page({ id: "x", title: "", slug: "a" }), NOW), null);
  assert.equal(pageToPost(page({ id: "x", title: "a", slug: "" }), NOW), null);
});

test("予約記事は公開日時を過ぎたら公開扱いになる（日付だけなら日本時間9時）", () => {
  assert.equal(isScheduledPostDue("2026-11-03", Date.parse("2026-11-02T23:59:59Z")), false);
  assert.equal(isScheduledPostDue("2026-11-03", Date.parse("2026-11-03T00:00:00Z")), true);
  assert.equal(isScheduledPostDue("", NOW), false);
  const scheduled = page({ id: "s", title: "t", slug: "s", status: "scheduled", publishedAt: "2026-11-01T09:00:00+09:00" });
  assert.equal(pageToPost(scheduled, Date.parse("2026-10-31T23:59:00Z")).status, "scheduled");
  assert.equal(pageToPost(scheduled, Date.parse("2026-11-01T00:00:00Z")).status, "published");
});

test("同じslugの記事は公開日時が新しいほうを残し、新しい順に並べる", () => {
  const posts = latestBySlug([
    { slug: "a", publishedAt: "2026-10-01", title: "古い" },
    { slug: "b", publishedAt: "2026-10-05", title: "B" },
    { slug: "a", publishedAt: "2026-10-09", title: "新しい" },
  ]);
  assert.deepEqual(posts.map((p) => p.title), ["新しい", "B"]);
});

test("本文のHTMLは文字をエスケープし、見出しに目次用のidを付ける", () => {
  const { html, headings } = blocksToHtml([
    block("h1", "heading_1", { rich_text: rt("大見出し") }),
    block("p1", "paragraph", { rich_text: rt("<script>alert(1)</script>") }),
    block("h3", "heading_3", { rich_text: rt("小見出し") }),
    block("l1", "bulleted_list_item", { rich_text: rt("一つ目") }, [block("l1a", "bulleted_list_item", { rich_text: rt("入れ子") })]),
    block("l2", "bulleted_list_item", { rich_text: rt("二つ目") }),
    block("n1", "numbered_list_item", { rich_text: rt("手順1") }),
    block("c1", "callout", { rich_text: rt("ポイント"), icon: { type: "emoji", emoji: "💡" } }),
  ]);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<h2 id="sec-1">大見出し<\/h2>/);
  assert.match(html, /<h3 id="sec-2">小見出し<\/h3>/);
  assert.deepEqual(headings, [{ id: "sec-1", text: "大見出し" }]);
  assert.match(html, /<ul><li>一つ目<ul><li>入れ子<\/li><\/ul><\/li><li>二つ目<\/li><\/ul><ol><li>手順1<\/li><\/ol>/);
  assert.match(html, /class="post-callout"/);
});

test("リンクと画像：社内リンクは同じタブ、外部は新しいタブ、Notionの画像はプロキシ経由", () => {
  const { html } = blocksToHtml([
    block("p", "paragraph", {
      rich_text: [
        ...rt("料金", { href: "https://hokokukakumei.com/#price" }),
        ...rt("外部", { href: "https://example.com/x" }),
        ...rt("社内メモ", { href: "https://www.notion.so/abc" }),
        ...rt("太字", { annotations: { bold: true } }),
      ],
    }),
    block(IMAGE_ID, "image", { type: "file", file: { url: "https://files.example/a.png" }, caption: rt("図解") }),
    block("img2", "image", { type: "external", external: { url: "https://cdn.example/b.png" }, caption: [] }),
  ]);
  assert.match(html, /<a href="\/#price">料金<\/a>/);
  assert.match(html, /<a href="https:\/\/example.com\/x" target="_blank" rel="noopener">外部<\/a>/);
  assert.doesNotMatch(html, /notion\.so/);
  assert.match(html, /<strong>太字<\/strong>/);
  // 本文の Notion の画像は w=1280 の縮小版（WebP）を1つだけ。srcset は付けない（元が1280pxより小さい画像が小さく出るため）
  assert.match(html, new RegExp(`<img src="/api/notion-image\\?id=${IMAGE_ID}&amp;w=1280" alt="図解" loading="lazy" decoding="async" />`));
  assert.match(html, /<figcaption>図解<\/figcaption>/);
  // 外部の画像はそのまま
  assert.match(html, /<img src="https:\/\/cdn.example\/b.png" alt="記事の図解" loading="lazy" decoding="async" \/>/);
  assert.doesNotMatch(html, /srcset|sizes=/);
  assert.doesNotMatch(blocksToHtml([block(IMAGE_ID, "image", { type: "file", file: { url: "u" }, caption: [] })], { skipImageId: IMAGE_ID }).html, /img/);
});

test("記事一覧は公開中だけを新しい順に返し、5分間はNotionに問い合わせない", async () => {
  const { client, store, advance } = makeStore();
  const posts = await store.listPosts();
  assert.deepEqual(posts.map((p) => p.slug), ["nippou-tsuzukanai", "line-group"]);
  assert.equal(posts[0].thumbnailUrl, `/api/notion-image?id=${IMAGE_ID}`);
  assert.equal(posts[0].thumbnailFromBody, true, "thumbnail_url が空なので本文の最初の画像");
  assert.equal(posts[1].thumbnailUrl, "https://example.com/b.jpg");
  assert.equal(posts[1].thumbnailFromBody, false, "thumbnail_url を指定した記事");
  await store.listPosts();
  assert.equal(client.calls.query, 1);
  advance(5 * 60 * 1000 + 1);
  await store.listPosts();
  assert.equal(client.calls.query, 2);
});

test("Notionが落ちても、直前に読めた記事一覧を返す", async () => {
  const pages = samplePages();
  const client = fakeClient({ pages, blocks: sampleBlocks() });
  let time = NOW;
  const store = createBlogStore({ client, now: () => time });
  await store.listPosts();
  client.dataSources.query = async () => {
    throw new Error("down");
  };
  time += 10 * 60 * 1000;
  assert.equal((await store.listPosts()).length, 2);
});

test("一覧ページ：記事カードと構造化データを出し、カテゴリ絞り込みはnoindexにする", async () => {
  const { store } = makeStore();
  const handlers = createHandlers(() => store);
  const res = fakeRes();
  await handlers.list({ url: "/blog", query: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["cache-control"], /s-maxage=300/);
  assert.match(res.body, /<h1>報告革命ブログ/);
  assert.match(res.body, /href="\/blog\/nippou-tsuzukanai"/);
  assert.doesNotMatch(res.body, /draft-post|scheduled-post/);
  assert.match(res.body, /"@type":"Blog"/);
  assert.match(res.body, /<link rel="canonical" href="https:\/\/hokokukakumei.com\/blog" \/>/);
  assert.match(res.body, /content="index, follow/);

  const filtered = fakeRes();
  await handlers.list({ url: "/blog?category=tools", query: { category: "tools" } }, filtered);
  assert.match(filtered.body, /content="noindex, follow"/);
  assert.doesNotMatch(filtered.body, /rel="canonical"/, "絞り込みは noindex なので canonical を出さない");
  assert.match(filtered.body, /line-group/);
  assert.doesNotMatch(filtered.body, /href="\/blog\/nippou-tsuzukanai"/);
});

test("記事ページ：本文・目次・canonical・BlogPostingを出し、アイキャッチの画像は本文で重ねない", async () => {
  const { store } = makeStore();
  const res = fakeRes();
  await createHandlers(() => store).article({ url: "/api/blog-post?slug=nippou-tsuzukanai", query: { slug: "nippou-tsuzukanai" } }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<title>日報が続かない理由｜報告革命<\/title>/);
  assert.match(res.body, /<h1>日報が続かない理由<\/h1>/);
  assert.match(res.body, /<link rel="canonical" href="https:\/\/hokokukakumei.com\/blog\/nippou-tsuzukanai" \/>/);
  assert.match(res.body, /<nav class="post-toc"/);
  assert.match(res.body, /href="#sec-2">仕組みで解決する/);
  assert.match(res.body, /"@type":"BlogPosting"/);
  assert.match(res.body, /"@type":"BreadcrumbList"/);
  // 記事の終わりの申し込み欄に LINE の相談は置かない（LINE はフッターの「お問い合わせ」だけ）
  assert.doesNotMatch(res.body, /data-line-cta="blog"|画面の説明を聞/);
  assert.match(res.body, /href="https:\/\/lin.ee\/RuumZrp" target="_blank" rel="noopener" data-line-cta="footer"/);
  // thumbnail_url が空なので本文の最初の画像がアイキャッチ（切らずに出す印つき）
  assert.match(res.body, new RegExp(`<figure class="post-eyecatch post-eyecatch-whole"><img src="/api/notion-image\\?id=${IMAGE_ID}"`));
  assert.match(res.body, new RegExp(`<meta property="og:image" content="https://hokokukakumei.com/api/notion-image\\?id=${IMAGE_ID}"`));
  const body = res.body.slice(res.body.indexOf('<div class="post-body">'), res.body.indexOf('<aside class="post-cta"'));
  assert.doesNotMatch(body, new RegExp(IMAGE_ID), "本文ではアイキャッチの画像を重ねない");
  assert.match(body, /はじめに/);

  // パンくずの先頭はサービス名でトップへ（記事から LP へのリンクの文字と、検索結果のパンくず表示になる）
  assert.match(res.body, /<nav class="breadcrumb" aria-label="パンくずリスト"><ol><li><a href="\/">報告革命<\/a><\/li>/);
  const graph = JSON.parse(res.body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
  const crumbs = graph.find((item) => item["@type"] === "BreadcrumbList").itemListElement;
  assert.deepEqual([crumbs[0].name, crumbs[0].item], ["報告革命", "https://hokokukakumei.com/"]);
  // 運営会社は LP と同じ @id なので、中身も LP の構造化データと一致させる
  const lp = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const lpOrganization = JSON.parse(lp.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"].find(
    (item) => item["@type"] === "Organization",
  );
  const blogOrganization = graph.find((item) => item["@type"] === "Organization");
  for (const key of ["@id", "name", "alternateName", "url", "logo", "sameAs", "address"]) {
    assert.deepEqual(blogOrganization[key], lpOrganization[key], key);
  }
  assert.match(res.body, /あわせて読みたい記事/);
});

test("本番データの形：1枚目の画像のキャプションがアイキャッチのaltに入り、figcaptionは増えない", async () => {
  const pageId = "41081034-d2a0-8124-ba33-c7ffd467e966";
  const eyecatchId = "3e9f136d-92f4-40c5-87c0-1b055263a488";
  const bodyImageId = "10c91c34-acb7-4d1f-bc00-e1cf95e36103";
  const html = await renderArticle(
    [page({ id: pageId, title: "社長が現場から離れるには？順番と、離れたあとも状況をつかむ仕組み", slug: "shacho-genba-hanareru", publishedAt: "2026-11-06T00:00:00.000Z" })],
    {
      [pageId]: [
        notionImage(eyecatchId, pageId, notionRichText("社長が現場から離れるイメージ")),
        block("b1", "paragraph", { rich_text: notionRichText("「自分が現場に出ないと、店が回らない」") }),
        block("b2", "heading_2", { rich_text: notionRichText("社長が現場から離れられない3つの理由") }),
        notionImage(bodyImageId, pageId, notionRichText("現場の仕事を抱え込んでいる社長のイメージ")),
      ],
    },
    "shacho-genba-hanareru",
  );
  assert.equal(
    eyecatchOf(html),
    `<figure class="post-eyecatch post-eyecatch-whole"><img src="/api/notion-image?id=${eyecatchId}" srcset="${[640, 960, 1280]
      .map((w) => `/api/notion-image?id=${eyecatchId}&amp;w=${w} ${w}w`)
      .join(", ")}" sizes="(min-width: 840px) 800px, 100vw" alt="社長が現場から離れるイメージ" width="1600" height="900" fetchpriority="high" decoding="async" /></figure>`,
  );
  assert.deepEqual(html.match(/<figcaption>.*?<\/figcaption>/g), ["<figcaption>現場の仕事を抱え込んでいる社長のイメージ</figcaption>"], "本文の画像のキャプションだけ");
  assert.match(html, new RegExp(`<img src="/api/notion-image\\?id=${bodyImageId}&amp;w=1280" alt="現場の仕事を抱え込んでいる社長のイメージ" loading="lazy" decoding="async" />`));
});

test("本文の最初の画像をアイキャッチにしたときは、縦長・正方形でも切らずに出す（本文からは外すため）", () => {
  const css = fs.readFileSync(path.join(root, "blog.css"), "utf8");
  // 普段のアイキャッチ（thumbnail_url の 1600×900）は 16:9 に合わせて切る
  assert.match(css, /\.post-eyecatch img \{[^}]*aspect-ratio: 16 \/ 9;[^}]*object-fit: cover;/);
  // 本文の画像で代わりにしたときは、同じ 16:9 の枠に全体を収め、余白は淡い背景
  assert.match(css, /\.post-eyecatch-whole img \{\s*object-fit: contain;\s*\}/);
  assert.match(css, /\.post-eyecatch \{[^}]*background: var\(--brand-soft\);/);
});

test("例文・ひな形の枠は、改行と字下げを残したまま長い行を折り返す（スマホで右に切れないように）", () => {
  const css = fs.readFileSync(path.join(root, "blog.css"), "utf8");
  const rule = css.match(/\n\.post-code \{([^}]*)\}/)[1];
  assert.match(rule, /white-space: pre-wrap;/);
  assert.match(rule, /overflow-wrap: anywhere;/);
});

test("アイキャッチのalt：キャプションが空や空白だけなら記事の題名を使い、記号はエスケープする", async () => {
  const altFor = async (caption) => {
    const html = await renderArticle(
      [page({ id: "p", title: "題名の\"引用\"と<記号>", slug: "s" })],
      { p: [notionImage(IMAGE_ID, "p", caption)] },
      "s",
    );
    return eyecatchOf(html).match(/alt="([^"]*)"/)[1];
  };
  const titleAlt = "題名の&quot;引用&quot;と&lt;記号&gt;";
  assert.equal(await altFor([]), titleAlt);
  assert.equal(await altFor(notionRichText("  \n ")), titleAlt);
  assert.equal(await altFor(notionRichText('"現場"と<社長>')), "&quot;現場&quot;と&lt;社長&gt;");
  assert.equal(await altFor([...notionRichText("分かれた"), ...notionRichText("キャプション")]), "分かれたキャプション");
});

test("thumbnail_urlを指定した記事は別の画像がアイキャッチなので、altは題名にして1枚目は本文に残す", async () => {
  const html = await renderArticle(
    [page({ id: "p", title: "題名", slug: "s", thumb: "https://example.com/own.jpg" })],
    { p: [notionImage(IMAGE_ID, "p", notionRichText("本文の図"))] },
    "s",
  );
  // 外部の画像は縮小版を作れないので srcset なし（大きさだけ決めて、読み込み中に下の行がずれないようにする）
  // thumbnail_url の画像は 16:9 で用意しているので、今までどおり（post-eyecatch-whole を付けない）
  assert.equal(eyecatchOf(html), '<figure class="post-eyecatch"><img src="https://example.com/own.jpg" alt="題名" width="1600" height="900" fetchpriority="high" decoding="async" /></figure>');
  assert.match(html, /<figcaption>本文の図<\/figcaption>/);
});

test("画像のない記事や最初の画像を読めない記事は、アイキャッチなしで一覧に出す", async () => {
  const noImage = createBlogStore({ client: fakeClient({ pages: [page({ id: "p", title: "題名", slug: "s" })] }), now: () => NOW });
  const [post] = await noImage.listPosts();
  assert.equal(post.thumbnailUrl, "");
  assert.equal(post.thumbnailCaption, "");

  const client = fakeClient({ pages: [page({ id: "p", title: "題名", slug: "s" })] });
  client.blocks.children.list = async () => {
    throw new Error("notion down");
  };
  const [failed] = await createBlogStore({ client, now: () => NOW }).listPosts();
  assert.equal(failed.thumbnailUrl, "");
  assert.equal(failed.thumbnailCaption, "");
});

test("下書き・存在しない記事は404、Notionのキーがなければ一覧は準備中でnoindex", async () => {
  const { store } = makeStore();
  const handlers = createHandlers(() => store);
  for (const slug of ["draft-post", "scheduled-post", "nothing"]) {
    const res = fakeRes();
    await handlers.article({ url: `/blog/${slug}`, query: {} }, res);
    assert.equal(res.statusCode, 404, slug);
    assert.match(res.body, /noindex/);
  }

  const noKey = createHandlers(() => null);
  const list = fakeRes();
  await noKey.list({ url: "/blog", query: {} }, list);
  assert.equal(list.statusCode, 200);
  assert.match(list.body, /記事を準備しています/);
  assert.match(list.body, /content="noindex, follow"/);
  const article = fakeRes();
  await noKey.article({ url: "/blog/x", query: { slug: "x" } }, article);
  assert.equal(article.statusCode, 404);
});

test("Notionの障害時、直前の正常値がない記事・一覧・サイトマップ・RSSは503で再試行を促す", async () => {
  const client = fakeClient({ pages: samplePages(), failQuery: true });
  const handlers = createHandlers(() => createBlogStore({ client, now: () => NOW }));
  const article = fakeRes();
  await handlers.article({ url: "/blog/x", query: { slug: "x" } }, article);
  assert.equal(article.statusCode, 503);
  const list = fakeRes();
  await handlers.list({ url: "/blog", query: {} }, list);
  assert.match(list.body, /記事を読み込めませんでした/);
  const sitemap = fakeRes();
  const rss = fakeRes();
  await handlers.sitemap({ url: "/sitemap.xml" }, sitemap);
  await handlers.feed({ url: "/blog/feed.xml" }, rss);
  for (const res of [article, list, sitemap, rss]) {
    assert.equal(res.statusCode, 503);
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(res.headers["retry-after"], "300");
    assert.doesNotMatch(res.body, /<urlset|<rss/);
  }
});

test("サイトマップとRSSに公開中の記事が入り、キーがなくてもLPのURLは返す", async () => {
  const { store } = makeStore();
  const res = fakeRes();
  await createHandlers(() => store).sitemap({ url: "/sitemap.xml" }, res);
  assert.match(res.headers["content-type"], /application\/xml/);
  assert.match(res.body, /<loc>https:\/\/hokokukakumei.com\/<\/loc>/);
  assert.match(res.body, /<loc>https:\/\/hokokukakumei.com\/blog<\/loc>/);
  assert.match(res.body, /<loc>https:\/\/hokokukakumei.com\/blog\/nippou-tsuzukanai<\/loc>\n    <lastmod>2026-10-20<\/lastmod>/);
  assert.doesNotMatch(res.body, /draft-post/);

  const feed = fakeRes();
  await createHandlers(() => store).feed({ url: "/blog/feed.xml" }, feed);
  assert.match(feed.body, /<rss version="2.0" xmlns:atom="http:\/\/www.w3.org\/2005\/Atom">/);
  assert.match(feed.body, /<atom:link href="https:\/\/hokokukakumei.com\/blog\/feed.xml" rel="self" type="application\/rss\+xml" \/>/);
  // 最後に更新された記事の日時（fakeClient の last_edited_time）
  assert.match(feed.body, /<lastBuildDate>Tue, 20 Oct 2026 00:00:00 GMT<\/lastBuildDate>/);
  assert.match(feed.body, /<title>日報が続かない理由<\/title>/);

  const empty = fakeRes();
  await createHandlers(() => null).sitemap({ url: "/sitemap.xml" }, empty);
  assert.match(empty.body, /<loc>https:\/\/hokokukakumei.com\/<\/loc>/);
  assert.doesNotMatch(empty.body, /\/blog/);
  // 用途別ページと導入事例は、記事の取得に関係なくサイトマップに載せる
  for (const body of [res.body, empty.body]) {
    for (const page of ["nippo-app", "shanai-sns", "kanoe-case"]) {
      assert.match(body, new RegExp(`<loc>https://hokokukakumei.com/${page}</loc>`));
      assert.ok(fs.existsSync(path.join(root, `${page}.html`)), `${page}.html がない`);
    }
  }
});

test("ブログのフッターと llms.txt からカノエの導入事例へ案内する", async () => {
  const { store } = makeStore();
  const res = fakeRes();
  await createHandlers(() => store).list({ url: "/blog", query: {} }, res);
  const footer = res.body.slice(res.body.indexOf('<footer class="site-footer">'));
  assert.match(footer, /<a href="\/movie">使い方動画<\/a>\s*<a href="\/kanoe-case">カノエの導入事例<\/a>/);
  const llms = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
  assert.ok(llms.includes("[カノエの導入事例](https://hokokukakumei.com/kanoe-case)"));
});

test("記事末の案内：日報・報告の記事は日報アプリ、情報共有ツールの記事は社内SNSのページへもリンクする", async () => {
  const { store } = makeStore();
  const handlers = createHandlers(() => store);
  const report = fakeRes();
  await handlers.article({ url: "/api/blog-post?slug=nippou-tsuzukanai", query: { slug: "nippou-tsuzukanai" } }, report);
  const reportCta = report.body.slice(report.body.indexOf('<aside class="post-cta"'));
  assert.match(reportCta, /<a class="post-cta-link" href="\/nippo-app">日報アプリとしての使い方を見る<\/a>/);
  assert.doesNotMatch(reportCta, /href="\/shanai-sns"[^>]*>社内SNSとしての使い方/);

  const tools = fakeRes();
  await handlers.article({ url: "/api/blog-post?slug=line-group", query: { slug: "line-group" } }, tools);
  const toolsCta = tools.body.slice(tools.body.indexOf('<aside class="post-cta"'));
  assert.match(toolsCta, /<a class="post-cta-link" href="\/shanai-sns">社内SNSとしての使い方を見る<\/a>/);

  // フッターからはどのページでも両方へ
  for (const body of [report.body, tools.body]) {
    assert.match(body, /<a href="\/nippo-app">日報アプリとして<\/a>/);
    assert.match(body, /<a href="\/shanai-sns">社内SNSとして<\/a>/);
  }
});

test("画像プロキシ：不正なidは404、Notionの画像はそのまま返して長めにキャッシュする", async () => {
  const images = { [IMAGE_ID]: { type: "image", image: { type: "file", file: { url: "https://files.example/a.png" } } } };
  const client = fakeClient({ pages: samplePages(), images });
  const handlers = createHandlers(() => createBlogStore({ client, now: () => NOW }));
  const bad = fakeRes();
  await handlers.image({ url: "/api/notion-image?id=../../etc", query: { id: "../../etc" } }, bad);
  assert.equal(bad.statusCode, 404);

  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    assert.equal(url, "https://files.example/a.png");
    return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
  };
  try {
    const res = fakeRes();
    await handlers.image({ url: `/api/notion-image?id=${IMAGE_ID}`, query: { id: IMAGE_ID } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["content-type"], "image/png");
    assert.match(res.headers["cache-control"], /s-maxage=86400/);
    assert.equal(res.body.length, 4);
  } finally {
    global.fetch = originalFetch;
  }
});

test("Vercelの設定：ブログとサイトマップを関数へ流し、静的なsitemap.xmlは置かない", () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  const rewrites = Object.fromEntries(config.rewrites.map((r) => [r.source, r.destination]));
  assert.equal(rewrites["/blog"], "/api/blog");
  assert.equal(rewrites["/blog/:slug"], "/api/blog-post?slug=:slug");
  assert.equal(rewrites["/sitemap.xml"], "/api/sitemap");
  assert.ok(!fs.existsSync(path.join(root, "sitemap.xml")));
  for (const name of ["blog", "blog-post", "notion-image", "sitemap", "blog-feed"]) {
    assert.ok(fs.existsSync(path.join(root, "api", `${name}.js`)), name);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(pkg.dependencies["@notionhq/client"], "5.16.0");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  // ヘッダー（PC）・スマホのメニュー・フッターの3か所からブログへ
  assert.equal((html.match(/<a href="\/blog">ブログ<\/a>/g) || []).length, 3, "ヘッダー・メニュー・フッター");
  assert.match(html, /<a href="\/blog">ブログの記事をすべて見る<\/a>/);
});

test("最終更新の日付：サイトマップの lastmod・構造化データの dateModified・フッターの「最終更新」が同じ日", () => {
  const pages = STATIC_URLS.filter((url) => url.file);
  assert.deepEqual(pages.map((url) => url.file), ["index.html", "nippo-app.html", "shanai-sns.html", "line-works-chatwork-hikaku.html", "movie.html", "kanoe-case.html"]);
  for (const url of pages) {
    const html = fs.readFileSync(path.join(root, url.file), "utf8");
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
    const webPage = graph.find((item) => item["@type"] === "WebPage");
    assert.equal(webPage.dateModified, url.lastmod, `${url.file} の dateModified`);
    const footer = html.slice(html.indexOf('<div class="footer-legal">'));
    const shown = footer.match(/<p>最終更新：<time datetime="([\d-]+)">(\d+)年(\d+)月(\d+)日<\/time>/);
    assert.ok(shown, `${url.file} のフッターに最終更新がない`);
    assert.equal(shown[1], url.lastmod, `${url.file} のフッターの datetime`);
    const [, , y, m, d] = shown.map(Number);
    assert.equal(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, url.lastmod, `${url.file} のフッターの日付`);
  }
});

function fakeSharpFactory(calls) {
  return (input) => {
    const chain = {
      rotate: () => chain,
      resize: (options) => (calls.push(["resize", options]), chain),
      webp: (options) => (calls.push(["webp", options]), chain),
      toBuffer: async () => Buffer.from(`webp:${input.length}`),
    };
    return chain;
  };
}

// req.query（Vercel が作る）と URL の両方を渡す。query を省くと URL から読む道を通る
function imageRequest(handlers, search, query) {
  const res = fakeRes();
  const req = query === undefined ? { url: `/api/notion-image?${search}` } : { url: `/api/notion-image?${search}`, query };
  return handlers.image(req, res).then(() => res);
}

function withFetch(fake, run) {
  const originalFetch = global.fetch;
  global.fetch = fake;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      global.fetch = originalFetch;
    });
}

function imageStore() {
  const images = { [IMAGE_ID]: { type: "image", image: { type: "file", file: { url: "https://files.example/a.jpg" } } } };
  return () => createBlogStore({ client: fakeClient({ pages: samplePages(), images }), now: () => NOW });
}

test("画像プロキシ：?w=640|960|1280 は WebP に縮小し、縮小できなければ元の画像を返す", async () => {
  const store = imageStore();
  const calls = [];
  const jpeg = async () => new Response(new Uint8Array([255, 216, 255, 224]), { headers: { "content-type": "image/jpeg; charset=binary" } });
  await withFetch(jpeg, async () => {
    const handlers = createHandlers(store, { resizeImage: createImageResizer({ sharp: () => fakeSharpFactory(calls) }) });
    const small = await imageRequest(handlers, `id=${IMAGE_ID}&w=640`, { id: IMAGE_ID, w: "640" });
    assert.equal(small.statusCode, 200);
    assert.equal(small.headers["content-type"], "image/webp");
    assert.match(small.headers["cache-control"], /s-maxage=86400/);
    assert.equal(small.body.toString(), "webp:4");
    assert.deepEqual(calls, [["resize", { width: 640, withoutEnlargement: true }], ["webp", { quality: 72 }]]);

    // og:image・RSS に使う元の画像（w なし）は JPEG のまま
    const original = await imageRequest(handlers, `id=${IMAGE_ID}`, { id: IMAGE_ID });
    assert.equal(original.statusCode, 200);
    assert.equal(original.headers["content-type"], "image/jpeg");
    assert.equal(original.body.length, 4);

    // 縮小の関数を渡さない関数（一覧・記事など）は、w があっても元の画像
    const plain = await imageRequest(createHandlers(store), `id=${IMAGE_ID}&w=960`, { id: IMAGE_ID, w: "960" });
    assert.equal(plain.headers["content-type"], "image/jpeg");

    // sharp が無い・変換に失敗したときは、元の画像を返す（記事の画像を出さないよりよい）
    const noSharp = await imageRequest(createHandlers(store, { resizeImage: createImageResizer({ sharp: () => null }) }), `id=${IMAGE_ID}&w=960`, { id: IMAGE_ID, w: "960" });
    assert.equal(noSharp.statusCode, 200);
    assert.equal(noSharp.headers["content-type"], "image/jpeg");
    const broken = () => ({ rotate() { throw new Error("broken"); } });
    const originalError = console.error;
    console.error = () => {};
    try {
      const failed = await imageRequest(createHandlers(store, { resizeImage: createImageResizer({ sharp: () => broken }) }), `id=${IMAGE_ID}&w=1280`, { id: IMAGE_ID, w: "1280" });
      assert.equal(failed.headers["content-type"], "image/jpeg");
    } finally {
      console.error = originalError;
    }
  });

  // GIF・SVG は縮小しない（sharp を呼ばない）
  const gifCalls = [];
  const resize = createImageResizer({ sharp: () => fakeSharpFactory(gifCalls) });
  assert.equal(await resize(Buffer.from("GIF89a"), "image/gif", 640), null);
  assert.equal(await resize(Buffer.from("<svg/>"), "image/svg+xml", 640), null);
  assert.deepEqual(gifCalls, []);
});

test("画像プロキシ：w は 640・960・1280 をその書き方でだけ受け付け、ほかは 400（CDN のキャッシュを分けない）", async () => {
  const store = imageStore();
  let fetched = 0;
  await withFetch(async () => (fetched++, new Response(new Uint8Array([255, 216]), { headers: { "content-type": "image/jpeg" } })), async () => {
    const handlers = createHandlers(store, { resizeImage: async () => Buffer.from("webp") });
    const bad = ["0640", "640.0", "6.4e2", "0x280", " 640", "640 ", "+640", "", "500", "2000", "abc", "Infinity"];
    for (const w of bad) {
      // Vercel の req.query から
      const viaQuery = await imageRequest(handlers, `id=${IMAGE_ID}&w=${encodeURIComponent(w)}`, { id: IMAGE_ID, w });
      assert.equal(viaQuery.statusCode, 400, `w=${JSON.stringify(w)}（query）`);
      assert.match(viaQuery.headers["cache-control"], /max-age=/, "400 も短くキャッシュする");
      // URL だけのとき（req.query なし）も同じ
      const viaUrl = await imageRequest(handlers, `id=${IMAGE_ID}&w=${encodeURIComponent(w)}`);
      assert.equal(viaUrl.statusCode, 400, `w=${JSON.stringify(w)}（URL）`);
    }
    // 2つ以上の w も 400
    assert.equal((await imageRequest(handlers, `id=${IMAGE_ID}&w=640&w=960`, { id: IMAGE_ID, w: ["640", "960"] })).statusCode, 400);
    assert.equal((await imageRequest(handlers, `id=${IMAGE_ID}&w=640&w=640`)).statusCode, 400);
    assert.equal(fetched, 0, "400 のときは Notion の画像を取りに行かない");

    for (const w of ["640", "960", "1280"]) {
      const ok = await imageRequest(handlers, `id=${IMAGE_ID}&w=${w}`, { id: IMAGE_ID, w });
      assert.equal(ok.statusCode, 200, `w=${w}`);
      assert.equal(ok.headers["content-type"], "image/webp");
    }
  });
});

test("画像プロキシ：id の書き方（大文字・ハイフンなし）は、本番で使う小文字・ハイフン付きへ 308 でそろえる", async () => {
  const store = imageStore();
  let fetched = 0;
  await withFetch(async () => (fetched++, new Response(new Uint8Array([255, 216]), { headers: { "content-type": "image/jpeg" } })), async () => {
    const handlers = createHandlers(store, { resizeImage: async () => Buffer.from("webp") });
    const forms = [
      [IMAGE_ID.replace(/-/g, ""), ""],
      [IMAGE_ID.replace(/-/g, ""), "960"],
      ["ABCDEF01-2345-6789-ABCD-EF0123456789", "640"],
      ["abcdef0123456789ABCDEF0123456789", ""],
      ["abcdef01-23456789-abcd-ef0123456789", "1280"],
    ];
    for (const [id, w] of forms) {
      const search = `id=${id}${w ? `&w=${w}` : ""}`;
      const res = await imageRequest(handlers, search, w ? { id, w } : { id });
      assert.equal(res.statusCode, 308, search);
      const canonical = id.toLowerCase().replace(/-/g, "").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
      assert.equal(res.headers.location, `/api/notion-image?id=${canonical}${w ? `&w=${w}` : ""}`, search);
      assert.match(res.headers["cache-control"], /s-maxage=86400/);
      // 行き先はそのまま 200（308 が続かない）
      const next = new URL(res.headers.location, "https://hokokukakumei.com");
      const query = Object.fromEntries(next.searchParams);
      if (query.id === IMAGE_ID) assert.equal((await imageRequest(handlers, next.search.slice(1), query)).statusCode, 200);
      else assert.notEqual((await imageRequest(handlers, next.search.slice(1), query)).statusCode, 308);
    }
    // 本番の記事・RSS・og:image が使う形（小文字・ハイフン付き）はそのまま返す
    const before = fetched;
    assert.equal((await imageRequest(handlers, `id=${IMAGE_ID}`, { id: IMAGE_ID })).statusCode, 200);
    assert.equal(fetched, before + 1);

    // 形の違う id・id が2つは 404（今までどおり）
    for (const id of ["../../etc", `${IMAGE_ID}0`, `${IMAGE_ID.slice(0, -1)}g`, ""]) {
      assert.equal((await imageRequest(handlers, `id=${encodeURIComponent(id)}`, { id })).statusCode, 404, id);
    }
    assert.equal((await imageRequest(handlers, `id=${IMAGE_ID}&id=${IMAGE_ID}`, { id: [IMAGE_ID, IMAGE_ID] })).statusCode, 404);
  });
});

test("sharp は画像の関数（api/notion-image.js）だけが読み、ほかの関数には同梱しない", () => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
  // 縮小の部品を読むのは notion-image.js だけ。sharp を読むのはその部品だけ
  assert.match(read("api/notion-image.js"), /require\("\.\/_lib\/blog\/image-resize"\)/);
  assert.match(read("api/_lib/blog/image-resize.js"), /require\("sharp"\)/);
  const libFiles = fs.readdirSync(path.join(root, "api/_lib/blog")).map((name) => `api/_lib/blog/${name}`);
  const apiFiles = fs.readdirSync(path.join(root, "api")).filter((name) => name.endsWith(".js")).map((name) => `api/${name}`);
  for (const rel of [...libFiles, ...apiFiles]) {
    if (rel === "api/_lib/blog/image-resize.js") continue;
    const source = read(rel);
    assert.doesNotMatch(source, /require\(\s*["']sharp["']\s*\)|from\s+["']sharp["']|import\(\s*["']sharp["']/, `${rel} が sharp を読んでいる`);
    if (rel !== "api/notion-image.js") assert.doesNotMatch(source, /require\(\s*["'][^"']*image-resize/, `${rel} が image-resize を読んでいる`);
  }
  // 実際に読み込んでも、一覧・記事・フィード・サイトマップの関数からは image-resize・sharp に届かない
  const { spawnSync } = require("node:child_process");
  const script = `
    for (const name of ["blog", "blog-post", "blog-feed", "sitemap"]) require(${JSON.stringify(path.join(root, "api"))} + "/" + name + ".js");
    const loaded = Object.keys(require.cache).filter((file) => /image-resize|[\\\\/]sharp[\\\\/]/.test(file));
    process.stdout.write(JSON.stringify(loaded));
  `;
  const child = spawnSync(process.execPath, ["-e", script], { cwd: root, encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), []);

  // vercel.json：sharp の本体（node_modules/@img）を同梱するのは notion-image.js だけ
  const config = JSON.parse(read("vercel.json"));
  assert.deepEqual(Object.keys(config.functions || {}), ["api/notion-image.js"]);
  assert.match(config.functions["api/notion-image.js"].includeFiles, /^node_modules\/@img\//);
});

test("404 ページのテーマの色はトップと同じ（CTA の色は使わない）", () => {
  const themeOf = (rel) => fs.readFileSync(path.join(root, rel), "utf8").match(/<meta name="theme-color" content="([^"]+)"/)[1];
  assert.equal(themeOf("404.html"), themeOf("index.html"));
  assert.notEqual(themeOf("404.html").toLowerCase(), "#c2410c");
});

test("一覧のカード：1枚目のサムネイルは先に読み、2枚目からは遅らせる。縮小版を srcset で出す", async () => {
  const { store } = makeStore();
  const res = fakeRes();
  await createHandlers(() => store).list({ url: "/blog", query: {} }, res);
  const thumbs = [...res.body.matchAll(/<img\b[^>]*class="post-card-thumb"[^>]*>|<img\b[^>]*src="[^"]*"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => /notion-image|example\.com\/b\.jpg/.test(tag));
  assert.equal(thumbs.length, 2);
  assert.match(thumbs[0], /fetchpriority="high"/);
  assert.doesNotMatch(thumbs[0], /loading="lazy"/);
  assert.match(thumbs[1], /loading="lazy"/);
  assert.doesNotMatch(thumbs[1], /fetchpriority/);
  for (const tag of thumbs) assert.match(tag, /width="1600" height="900"/);
  // Notion の画像だけ縮小版がある（外部の画像は srcset なし）
  const notionThumb = thumbs.find((tag) => tag.includes("notion-image"));
  assert.match(notionThumb, new RegExp(`srcset="/api/notion-image\\?id=${IMAGE_ID}&amp;w=640 640w, [^"]+&amp;w=1280 1280w" sizes="`));
});

test("記事末：書いた人（編集部・株式会社カノエ）と、案内のリンク（用途別ページが無いカテゴリはトップへ）", async () => {
  const html = await renderArticle(
    [page({ id: "p", title: "店長の育成", slug: "tencho", cats: ["management"], names: ["店舗・現場のマネジメント"] })],
    { p: [block("b1", "paragraph", { rich_text: rt("本文") })] },
    "tencho",
  );
  const author = html.slice(html.indexOf('<aside class="post-author"'), html.indexOf('<aside class="post-cta"'));
  assert.match(author, /<b>報告革命 編集部<\/b>（株式会社カノエ。ハウスクリーニングの現場の報告・連絡を報告革命で回しています）/);
  assert.match(author, /<a href="\/kanoe-case">カノエの現場で日報をどう使っているか<\/a>/);
  assert.match(author, /<a href="\/#company">/);
  const ctaStart = html.indexOf('<aside class="post-cta"');
  const cta = html.slice(ctaStart, html.indexOf("</aside>", ctaStart));
  assert.match(cta, /<a class="post-cta-link" href="\/">グループLINEの次に使う業務連絡アプリ『報告革命』を見る<\/a>/);
  assert.match(cta, /<a class="post-cta-link" href="\/#benefits">/);
  assert.doesNotMatch(cta, /href="\/(?:nippo-app|shanai-sns)"/);

  const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
  const posting = graph.find((item) => item["@type"] === "BlogPosting");
  assert.equal(posting.author.name, "報告革命 編集部");
  assert.equal(posting.author.url, "https://hokokukakumei.com/#company");
  assert.equal(posting.author.parentOrganization["@id"], "https://hokokukakumei.com/#organization");
});

test("本文のリンク：申し込みと公式LINEには計測の目印（blog-body）を付け、ほかの外部リンクは新しいタブ", () => {
  const { html } = blocksToHtml([
    block("p1", "paragraph", { rich_text: rt("無料ではじめる", { href: "https://app.hokokukakumei.com/signup" }) }),
    block("p2", "paragraph", { rich_text: rt("公式LINE", { href: "https://lin.ee/RuumZrp" }) }),
    block("p3", "paragraph", { rich_text: rt("にせもの", { href: "https://app.hokokukakumei.com.example.com/signup" }) }),
    block("p4", "paragraph", { rich_text: rt("記事", { href: "https://hokokukakumei.com/blog/x" }) }),
  ]);
  assert.match(html, /<a href="https:\/\/app.hokokukakumei.com\/signup" data-cta="blog-body">無料ではじめる<\/a>/);
  assert.match(html, /<a href="https:\/\/lin.ee\/RuumZrp" target="_blank" rel="noopener" data-line-cta="blog-body">公式LINE<\/a>/);
  assert.match(html, /<a href="https:\/\/app.hokokukakumei.com.example.com\/signup" target="_blank" rel="noopener">にせもの<\/a>/);
  assert.match(html, /<a href="\/blog\/x">記事<\/a>/);
});

test("ひな形のリンクは、日本語の名前で保存するボタンにする。配るファイルは実際にあり、検索結果には出さない", () => {
  const { DOWNLOADS } = require("../api/_lib/blog/blocks");
  const entries = Object.entries(DOWNLOADS);
  assert.ok(entries.length >= 1);
  for (const [file, name] of entries) {
    assert.match(file, /^\/assets\/downloads\/[a-z0-9-]+-20\d{6}\.xlsx$/, "名前に日付（長く残すキャッシュ用）");
    assert.match(name, /^[^\/\\"]+\.xlsx$/);
    const bytes = fs.readFileSync(path.join(__dirname, "..", file));
    assert.equal(bytes.subarray(0, 2).toString(), "PK", file);
    assert.ok(bytes.length < 1024 * 1024, `${file} が大きすぎる`);
    const { html } = blocksToHtml([block("d", "paragraph", { rich_text: rt("Excelをダウンロード", { href: `https://hokokukakumei.com${file}` }) })]);
    assert.equal(html, `<p><a class="post-download" href="${file}" download="${name}" data-download="${path.basename(file)}">Excelをダウンロード</a></p>`);
  }
  const { html } = blocksToHtml([block("n", "paragraph", { rich_text: rt("ほか", { href: "/assets/downloads/none.xlsx" }) })]);
  assert.equal(html, '<p><a href="/assets/downloads/none.xlsx">ほか</a></p>');
  const { headers } = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8"));
  assert.deepEqual(headers.find((item) => item.source === "/assets/downloads/(.*)").headers, [{ key: "X-Robots-Tag", value: "noindex" }]);
});

test("公開前に書き終えた予約記事は、記事・サイトマップ・RSSとも公開日から始まる", async () => {
  const publishedAt = "2026-11-01T09:00:00+09:00";
  const scheduled = page({ id: "s", slug: "new", title: "予約記事", status: "scheduled", publishedAt });
  const { store } = makeStore({ pages: [scheduled] });
  const handlers = createHandlers(() => store);
  const res = fakeRes();
  await handlers.article({ url: "/blog/new" }, res);
  assert.ok(res.body.includes(`"dateModified":"${publishedAt}"`));
  await handlers.sitemap({}, res);
  assert.equal(res.body.match(/<lastmod>2026-11-01<\/lastmod>/g).length, 2);
  await handlers.feed({}, res);
  assert.match(res.body, /<lastBuildDate>Sun, 01 Nov 2026 00:00:00 GMT<\/lastBuildDate>/);
  scheduled.last_edited_time = "2026-11-01T02:00:00Z";
  assert.equal(pageToPost(scheduled, NOW).updatedAt, scheduled.last_edited_time);
});

test("サイトマップとRSSは本文を取得せず、個別記事は本文と表示する関連記事3件だけ読む", async () => {
  const pages = Array.from({ length: 31 }, (_, i) => page({ id: String(i), slug: `item-${i}`, title: `記事${i}` }));
  const { store, client } = makeStore({ pages });
  const handlers = createHandlers(() => store);
  const res = fakeRes();
  await handlers.sitemap({}, res);
  await handlers.feed({}, res);
  assert.equal(client.calls.children, 0);
  await handlers.article({ url: "/blog/item-30" }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(client.calls.children, 4);
  await handlers.article({ url: "/blog/item-30" }, res);
  assert.equal(client.calls.children, 4);
});

test("テーマの近い記事を先に出し、例文・動画へ直接案内する。予約中の記事は混ぜない", async () => {
  const slugs = ["other", "nippo-comment", "tenpo-nippo-template", "line-group-shigoto-rule", "hikitsugi", "nippo-kakikata"];
  const pages = slugs.map((slug) => page({ id: slug, slug, title: slug, cats: ["report"],
    ...(slug === "nippo-kakikata" ? { status: "scheduled", publishedAt: "2026-12-15" } : {}) }));
  for (const [slug, url] of [["nippo-comment", "/nippo-app#comment-example"], ["line-group-shigoto-rule", "/shanai-sns#notice-example"], ["hikitsugi", "/movie?t=59"]]) {
    const html = await renderArticle(pages, {}, slug);
    assert.ok(html.includes(`class="post-cta-link" href="${url}"`));
    const related = html.slice(html.indexOf('<section class="related"'));
    const links = [...related.matchAll(/href="\/blog\/([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(links).size, 3);
    assert.ok(!links.includes("nippo-kakikata") && !links.includes(slug));
    if (slug === "nippo-comment") assert.equal(links[0], "tenpo-nippo-template");
  }
});

test("記事の途中の案内：製品に近い記事だけ、画面と「無料ではじめる」を2つ目の章の前に1つ出す", async () => {
  const blocks = ["1つ目の章", "2つ目の章", "3つ目の章"].flatMap((text, i) => [
    block(`h${i}`, "heading_2", { rich_text: notionRichText(text) }),
    block(`p${i}`, "paragraph", { rich_text: notionRichText(`${text}の本文 $& $1`) }),
  ]);
  const bodyOf = (html) => html.slice(html.indexOf('<div class="post-body">'), html.indexOf('<aside class="post-cta"'));
  const render = async (slug, list = blocks) => bodyOf(await renderArticle([page({ id: "p", title: "題名", slug, cats: ["report"] })], { p: list }, slug));

  for (const slug of ["nippo-kakikata", "kinkyu-renrakumou", "hikitsugi"]) {
    const body = await render(slug);
    assert.equal(body.split('<aside class="post-inline"').length, 2, `${slug} に1つだけ`);
    const at = body.indexOf('<aside class="post-inline"');
    assert.ok(at > body.indexOf("1つ目の章の本文") && at < body.indexOf(">2つ目の章</h2>"), slug);
    const box = body.slice(at, body.indexOf("</aside>", at));
    assert.match(box, /<a class="btn btn-cta" href="https:\/\/app\.hokokukakumei\.com\/signup" data-cta="blog-inline">/);
    const [, src, alt] = box.match(/<img src="\/([^"]+)" alt="([^"]+)" width="\d+" height="\d+" loading="lazy"/);
    assert.ok(fs.existsSync(path.join(root, src)), src);
    assert.ok(alt.length > 10);
    assert.doesNotMatch(box, /プロプラン|保存容量|LINEで相談/);
    assert.ok(body.includes("の本文 $&amp; $1"), "本文はそのまま");
  }

  // 導入の太字で答えが出ている既読の記事は、導入のすぐ後
  const kidoku = await render("line-kidoku-dare");
  assert.ok(kidoku.indexOf('<aside class="post-inline"') < kidoku.indexOf(">1つ目の章</h2>"));
  // 製品から遠い記事・章の少ない記事には出さない
  assert.ok(!(await render("nenmatsu-aisatsu")).includes("post-inline"));
  assert.ok(!(await render("nippo-kakikata", blocks.slice(0, 4))).includes("post-inline"));
});

test("取り下げた監視カメラの記事は、近い内容の「現場の状況を把握する4つの方法」へ転送する", () => {
  const { redirects } = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  assert.deepEqual(redirects.filter((r) => r.source.startsWith("/blog/")), [
    { source: "/blog/jugyoin-kanshi-camera", destination: "/blog/genba-jokyo-haaku", permanent: true },
  ]);
});
