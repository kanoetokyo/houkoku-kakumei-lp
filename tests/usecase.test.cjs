// 用途別ページ（/nippo-app・/shanai-sns）。「日報アプリ」「社内SNS」で検索する人に向けた LP の別ページ。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const lp = fs.readFileSync(path.join(root, "index.html"), "utf8");
const LINE_URL = "https://lin.ee/RuumZrp";

const PAGES = [
  { file: "nippo-app.html", path: "/nippo-app", keyword: "日報アプリ" },
  { file: "shanai-sns.html", path: "/shanai-sns", keyword: "社内SNS" },
];

const strip = (text) => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const jsonLd = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const block = (html, start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)) + end.length);

for (const page of PAGES) {
  const html = fs.readFileSync(path.join(root, page.file), "utf8");
  const url = `https://hokokukakumei.com${page.path}`;

  test(`${page.path}：タイトル・説明文・canonical・h1 に「${page.keyword}」とサービス名が入っている`, () => {
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(title.includes(page.keyword), title);
    assert.match(title, /｜報告革命$/);
    assert.ok(title.length <= 35, `タイトルは ${title.length} 文字`);
    const description = html.match(/<meta name="description" content="([^"]+)"/)[1];
    assert.ok(description.length >= 70 && description.length <= 130, `説明文は ${description.length} 文字`);
    assert.ok(description.includes(page.keyword));
    assert.match(html, new RegExp(`<link rel="canonical" href="${url}" />`));
    assert.match(html, new RegExp(`<meta property="og:url" content="${url}" />`));
    assert.match(html, /<meta name="robots" content="index, follow/);
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    const h1 = strip(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1]);
    assert.ok(h1.includes(page.keyword) && h1.includes("報告革命"), h1);
  });

  test(`${page.path}：構造化データ（パンくず・FAQ）が見えている内容と一致する`, () => {
    const graph = jsonLd(html)["@graph"];
    const webPage = graph.find((item) => item["@type"] === "WebPage");
    assert.equal(webPage.url, url);
    assert.equal(webPage.isPartOf["@id"], "https://hokokukakumei.com/#website");
    const crumbs = graph.find((item) => item["@type"] === "BreadcrumbList").itemListElement;
    assert.deepEqual(crumbs.map((c) => [c.name, c.item]), [["報告革命", "https://hokokukakumei.com/"], [page.keyword, url]]);
    assert.match(html, new RegExp(`<nav class="breadcrumb" aria-label="パンくずリスト"><ol><li><a href="/">報告革命</a></li><li aria-current="page">${page.keyword}</li>`));

    const faq = graph.find((item) => item["@type"] === "FAQPage");
    const visible = [...html.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [strip(m[1]), strip(m[2])]);
    assert.ok(visible.length >= 5);
    assert.deepEqual(faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
  });

  test(`${page.path}：フッター・計測タグ・アイコンが LP と同じで、画像・CSS・JSがそろっている`, () => {
    // フッターのリンクと注記（画面・商標・Metaピクセル）は LP と同じ。ロゴの並べ方は用途別ページの styles.css のまま
    for (const [start, end] of [['<nav class="footer-nav"', "</nav>"], ['<div class="footer-legal">', "</div>"]]) {
      // 最終更新の日付だけはページごとに違ってよい（サイトマップ・構造化データとそろっているかは blog.test.cjs が確かめる）
      const undated = (part) => part.replace(/<time datetime="[\d-]+">[^<]+<\/time>/, "<time></time>");
      assert.equal(undated(block(html, start, end)), undated(block(lp, start, end)), start);
    }
    assert.equal(block(html, "<!-- Google アナリティクス", "</script>"), block(lp, "<!-- Google アナリティクス", "</script>"));
    for (const name of ["/styles.css", "/usecase.css", "/script.js", "/meta-pixel.js"]) {
      assert.ok(html.includes(`"${name}"`), `${name} を読み込んでいない`);
      assert.ok(fs.existsSync(path.join(root, name)), `${name} がない`);
    }
    for (const m of html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) {
      assert.ok(fs.existsSync(path.join(root, m[1])), `${m[1]} がない`);
    }
    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    for (const hash of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(hash[1]), `#${hash[1]} の行き先がない`);
    for (const use of html.matchAll(/<use href="#([^"]+)"/g)) assert.ok(ids.has(use[1]), `#${use[1]} のアイコンがない`);
    for (const img of html.matchAll(/<img\b[^>]*>/g)) {
      assert.match(img[0], /\balt="/);
      assert.match(img[0], /\bwidth="\d+" height="\d+"/);
    }
  });

  test(`${page.path}：LINE はフッターの「お問い合わせ」だけ（相談をすすめるリンク・QR は置かない）。新しいタブで開き、押した場所を送る`, () => {
    const links = [...html.matchAll(/<a\b[^>]*href="https:\/\/lin\.ee[^"]*"[^>]*>/g)].map((m) => m[0]);
    assert.equal(links.length, 1);
    assert.match(links[0], /data-line-cta="footer"/);
    for (const word of ["LINEで相談", "画面の説明を聞", "ご相談", "final-qr", "line-qr"]) assert.ok(!html.includes(word), word);
    for (const link of links) {
      assert.ok(link.includes(`href="${LINE_URL}"`), link);
      assert.match(link, /target="_blank"/);
      assert.match(link, /rel="noopener"/);
      assert.match(link, /data-line-cta="[a-z]+"/);
    }
    // スマホ固定ボタンの表示切り替え（script.js）に使う目印
    for (const marker of ["data-hero-cta", "data-final-cta", "data-mobile-cta", "data-header"]) assert.ok(html.includes(marker), marker);
  });
}

test("LP からも用途別ページへリンクし、FAQ で日報アプリ・社内SNSとして使えることを答える", () => {
  const footer = block(lp, '<footer class="site-footer">', "</footer>");
  assert.match(footer, /<a href="\/nippo-app">日報アプリとして<\/a>/);
  assert.match(footer, /<a href="\/shanai-sns">社内SNSとして<\/a>/);
  assert.match(lp, /<a href="\/nippo-app">日報アプリ<\/a>としても/);
  assert.match(lp, /<a href="\/shanai-sns">社内SNS<\/a>としても/);
  const llms = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
  assert.match(llms, /https:\/\/hokokukakumei\.com\/nippo-app/);
  assert.match(llms, /https:\/\/hokokukakumei\.com\/shanai-sns/);
});

test("/nippo-app：0円・人数制限なしを最初に見せ、業種ごとの例とはじめ方まで1ページで読める", () => {
  const html = fs.readFileSync(path.join(root, "nippo-app.html"), "utf8");
  const hero = html.slice(html.indexOf('<section class="hero"'), html.indexOf('<section class="proof"'));
  assert.match(strip(hero), /無料の日報アプリ/);
  assert.match(strip(hero), /0円・人数の制限なし/);
  const order = ['class="hero"', 'id="price"', 'id="problem"', 'id="how"', 'id="examples"', 'id="choose"', 'id="steps"', 'id="reading"', 'id="faq"', 'id="contact"'];
  const positions = order.map((mark) => html.indexOf(mark));
  assert.ok(positions.every((at) => at > 0), String(positions));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  for (const mark of order) assert.equal(html.split(mark).length, 2, `${mark} は1つだけ`);
  for (const word of ["飲食店の日報", "美容室・整体の日報", "清掃・訪問サービスの日報"]) assert.ok(html.includes(word), word);
});
