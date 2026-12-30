// 用途別ページ（/nippo-app・/shanai-sns）とブログの共通スクリプト（script.js）。トップページは lp.js（tests/lp.test.cjs）。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeElement, recorder, memoryStorage, fakeObserverClass } = require("./helpers/fake-dom.cjs");

const root = path.join(__dirname, "..");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const SIGNUP_URL = "https://app.hokokukakumei.com/signup";

function setup({ observer, report, clipboard, productLinks = [], downloadLinks = [], search = "", sessionStorage, va, gtag, fbq, signupPlaces = ["hero", "sticky"], linePlaces = ["hero", "final"] } = {}) {
  const reveals = [new FakeElement(), new FakeElement()];
  const signupLinks = signupPlaces.map((place) => new FakeElement({ "data-cta": place }));
  const lineLinks = linePlaces.map((place) => new FakeElement({ "data-line-cta": place }));
  const faqs = ["無料で使えますか？", "パソコンがなくても使えますか？"].map((question) => {
    const item = new FakeElement();
    item.selectors = { summary: new FakeElement({ text: `\n  ${question}  ` }) };
    return item;
  });
  const sections = ["problem", "how", "price"].map((id) => new FakeElement({ id }));
  const nodes = {
    "[data-header]": new FakeElement(),
    "[data-mobile-cta]": new FakeElement(),
    "[data-hero-cta]": new FakeElement(),
    "[data-final-cta]": new FakeElement(),
  };
  if (report) {
    nodes["[data-copy-report]"] = report.button;
    nodes["#report-text"] = report.sample;
    nodes["#template [role=status]"] = report.status;
  }
  const timers = new Map();
  let timerId = 0;
  const observers = [];
  const window = {
    scrollY: 0,
    addEventListener() {},
    setTimeout: (handler) => {
      timerId += 1;
      timers.set(timerId, handler);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
    location: { search, origin: "https://hokokukakumei.com" },
    sessionStorage,
    va,
    gtag,
    fbq,
  };
  if (observer) window.IntersectionObserver = fakeObserverClass(observers);
  const document = {
    querySelector: (selector) => nodes[selector] || null,
    querySelectorAll: (selector) =>
      ({
        ".reveal": reveals,
        "article.post .post-body a, article.post .post-cta-link, article.post .post-author-link a": productLinks,
        "[data-download]": downloadLinks,
        "[data-cta]": signupLinks,
        "[data-line-cta]": lineLinks,
        ".faq-list details": faqs,
        "main > section[id]": sections,
      })[selector] || [],
  };
  vm.runInNewContext(script, { window, document, navigator: { clipboard }, IntersectionObserver: window.IntersectionObserver, URLSearchParams });
  const runTimers = () => {
    const pending = [...timers.values()];
    timers.clear();
    pending.forEach((handler) => handler());
  };
  return { nodes, reveals, observers, signupLinks, lineLinks, faqs, sections, runTimers };
}

const blogPage = () => require("../api/_lib/blog/pages").renderMessagePage({ title: "テスト", message: "テスト" });
const usecasePages = () => ["nippo-app.html", "shanai-sns.html"].map((name) => [name, fs.readFileSync(path.join(root, name), "utf8")]);

test("用途別ページとブログは、スタブ→解析→Metaピクセル→script.js の順に読み込み、GA4 は本番のドメインだけ", () => {
  for (const [name, page] of [["ブログ", blogPage()], ...usecasePages()]) {
    const stub = page.indexOf("window.va = window.va ||");
    const insights = page.indexOf('<script src="/_vercel/insights/script.js" defer></script>');
    const pixel = page.indexOf('<script src="/meta-pixel.js" defer></script>');
    const main = page.indexOf('<script src="/script.js" defer></script>');
    assert.ok(stub > 0 && insights > stub && pixel > insights && main > pixel, name);
    assert.match(page, /Meta Platforms, Inc\. の計測タグ/, `${name} に外部送信の表記がない`);
    assert.match(page, /gtag\/js\?id=G-C5X5KD0WKV/, name);
    assert.match(page, /location\.hostname === "hokokukakumei\.com"/, name);
    assert.ok(page.indexOf("function gtag()") < page.indexOf("script.js"), name);
    assert.doesNotMatch(page, /fonts\.googleapis\.com|fonts\.gstatic\.com/, name);
  }
});

test("用途別ページとブログの主な行動は「無料ではじめる」（/signup）で、LINE は文字のリンク", () => {
  for (const [name, page] of [["ブログ", blogPage()], ...usecasePages()]) {
    const signups = [...page.matchAll(/<a\b[^>]*data-cta="([a-z]+)"[^>]*>/g)];
    assert.ok(signups.length >= 2, name);
    for (const [tag] of signups) {
      assert.match(tag, new RegExp(`href="${SIGNUP_URL}"`), `${name}: ${tag}`);
      assert.match(tag, /class="btn btn-cta/, `${name}: ${tag}`);
      assert.doesNotMatch(tag, /target=/, `${name}: 申し込みは同じタブで開く`);
    }
    assert.ok(signups.some((m) => m[1] === "sticky"), `${name}: スマホの固定ボタン`);
    assert.doesNotMatch(page, /btn-line/, `${name}: LINE の緑のボタンが残っている`);
    assert.doesNotMatch(page, /1人月額550円（税込）。/, `${name}: 有料だけの書き方が残っている`);
  }
  for (const [name, page] of usecasePages()) {
    assert.match(page, /フリープラン/, name);
    // プロプラン・保存容量は書かない（2026-12-06 オーナー指示。トップページと同じ）
    assert.doesNotMatch(page.replace(/<!--[\s\S]*?-->/g, ""), /プロプラン|保存容量|5GB|550円/, name);
  }
});

test("utm_source 付きで来たら流入を送り、同じタブの申し込み・LINEクリックに流入元と場所を付ける", () => {
  const { events, va } = recorder();
  const storage = memoryStorage();
  const { signupLinks, lineLinks } = setup({ search: "?utm_source=note&utm_medium=referral&utm_campaign=intro_202612", sessionStorage: storage, va });
  assert.deepEqual(events, [["event", { name: "UTM Landing", data: { source: "note", campaign: "intro_202612" } }]]);
  assert.equal(storage.data.get("hk-source"), "note");

  signupLinks[1].fire("click");
  lineLinks[0].fire("click");
  assert.deepEqual(events.slice(1), [
    ["event", { name: "Signup Click", data: { position: "sticky", source: "note" } }],
    ["event", { name: "LINE Click", data: { position: "hero", source: "note" } }],
  ]);

  // 別のページに移っても、同じタブなら流入元を覚えている。流入イベントは二重に送らない
  const next = recorder();
  setup({ sessionStorage: storage, va: next.va }).signupLinks[0].fire("click");
  assert.deepEqual(next.events, [["event", { name: "Signup Click", data: { position: "hero", source: "note" } }]]);
});

test("UTMなし・sessionStorageが使えない・解析スクリプトがない環境でも動く", () => {
  const { events, va } = recorder();
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  setup({ search: "?utm_source=instagram", sessionStorage: blocked, va }).signupLinks[0].fire("click");
  assert.deepEqual(events.map(([, e]) => [e.name, e.data.source]), [["UTM Landing", "instagram"], ["Signup Click", "instagram"]]);

  const plain = recorder();
  setup({ va: plain.va }).lineLinks[0].fire("click");
  assert.deepEqual(plain.events, [["event", { name: "LINE Click", data: { position: "hero", source: "(none)" } }]]);

  assert.doesNotThrow(() => {
    const page = setup({ search: "?utm_source=note" });
    page.signupLinks[0].fire("click");
    page.lineLinks[0].fire("click");
    page.faqs[0].open = true;
    page.faqs[0].fire("toggle");
  });
});

test("Metaピクセル：「無料ではじめる」は Lead、LINE は Contact（押した場所つき）", () => {
  const meta = recorder();
  const { signupLinks, lineLinks } = setup({ fbq: meta.fbq });
  signupLinks[0].fire("click");
  lineLinks[1].fire("click");
  assert.deepEqual(meta.events, [
    ["track", "Lead", { content_name: "無料ではじめる", content_category: "hero" }],
    ["track", "Contact", { content_name: "LINE相談", content_category: "final" }],
  ]);
});

test("GA4：申し込みは signup_click、LINE は line_click（押した場所つき）、FAQ は開いたときだけ", () => {
  const ga = recorder();
  const { signupLinks, lineLinks, faqs } = setup({ gtag: ga.gtag });
  signupLinks[1].fire("click");
  lineLinks[0].fire("click");
  faqs[0].open = true;
  faqs[0].fire("toggle");
  faqs[0].open = false;
  faqs[0].fire("toggle");
  assert.deepEqual(ga.events, [
    ["event", "signup_click", { cta_position: "sticky" }],
    ["event", "line_click", { cta_position: "hero" }],
    ["event", "faq_open", { faq_question: "無料で使えますか？" }],
  ]);
});

test("ブログ本文の「無料ではじめる」・公式LINEのリンクも、記事末の案内と分けて数える（押した場所は blog-body）", () => {
  // Notion の本文の末尾に書いたリンク（全27本）。描画した HTML の目印をそのまま script.js に渡す
  const { blocksToHtml } = require("../api/_lib/blog/blocks");
  const paragraph = (id, text, href) => ({ id, type: "paragraph", has_children: false, paragraph: { rich_text: [{ plain_text: text, annotations: {}, href }] } });
  const { html } = blocksToHtml([
    paragraph("b1", "無料ではじめる", SIGNUP_URL),
    paragraph("b2", "公式LINE", "https://lin.ee/RuumZrp"),
    paragraph("b3", "ほかのサイト", "https://example.com/"),
  ]);
  const signupTags = [...html.matchAll(/<a\b[^>]*\bdata-cta="([^"]+)"[^>]*>/g)];
  const lineTags = [...html.matchAll(/<a\b[^>]*\bdata-line-cta="([^"]+)"[^>]*>/g)];
  assert.deepEqual(signupTags.map((m) => m[1]), ["blog-body"]);
  assert.deepEqual(lineTags.map((m) => m[1]), ["blog-body"]);
  assert.doesNotMatch(signupTags[0][0], /target=/, "申し込みは同じタブで開く");
  assert.match(lineTags[0][0], /target="_blank" rel="noopener"/);
  assert.equal((html.match(/data-(?:line-)?cta=/g) || []).length, 2, "ほかのサイトへのリンクは数えない");

  const events = recorder();
  const { signupLinks, lineLinks } = setup({
    gtag: events.gtag,
    fbq: events.fbq,
    signupPlaces: signupTags.map((m) => m[1]),
    linePlaces: lineTags.map((m) => m[1]),
  });
  signupLinks[0].fire("click");
  lineLinks[0].fire("click");
  assert.deepEqual(events.events, [
    ["event", "signup_click", { cta_position: "blog-body" }],
    ["track", "Lead", { content_name: "無料ではじめる", content_category: "blog-body" }],
    ["event", "line_click", { cta_position: "blog-body" }],
    ["track", "Contact", { content_name: "LINE相談", content_category: "blog-body" }],
  ]);
});

test("GA4：主な章が1秒以上画面に入っていたら section_view を送り、通り過ぎただけの章は送らない", () => {
  const ga = recorder();
  const { observers, sections, runTimers } = setup({ gtag: ga.gtag, observer: true });
  const sectionObserver = observers.find((o) => o.targets.includes(sections[0]));
  assert.ok(sectionObserver);
  sectionObserver.emit([[sections[0], true], [sections[1], true]]);
  sectionObserver.emit([[sections[1], false]]);
  assert.deepEqual(ga.events, [], "入った瞬間には送らない");
  runTimers();
  assert.deepEqual(ga.events, [["event", "section_view", { section_id: "problem" }]]);
});

test("IntersectionObserver がない環境でも内容と固定ボタンを表示する", () => {
  const { reveals, nodes } = setup();
  assert.ok(reveals.every((el) => el.classes.has("is-in")));
  assert.ok(nodes["[data-mobile-cta]"].classes.has("is-visible"));
});

test("スマホ固定の「無料ではじめる」はヒーローと最後のCTAが見えない間だけ出す", () => {
  const { observers, nodes } = setup({ observer: true });
  const cta = nodes["[data-mobile-cta]"];
  const ctaObserver = observers.find((o) => o.targets.includes(nodes["[data-hero-cta]"]));
  assert.ok(ctaObserver);
  assert.equal(cta.classes.has("is-visible"), false);
  ctaObserver.emit([[nodes["[data-hero-cta]"], false]]);
  assert.equal(cta.classes.has("is-visible"), true);
  ctaObserver.emit([[nodes["[data-final-cta]"], true]]);
  assert.equal(cta.classes.has("is-visible"), false);
  ctaObserver.emit([[nodes["[data-final-cta]"], false]]);
  assert.equal(cta.classes.has("is-visible"), true);
});

test("CSS：スクロール表示の印（.is-in）を、ほかの部品の色付けに単独で使わない", () => {
  // .is-in はスクロールで表示された要素に付く。`.is-in li` のように書くと、表示された章の箇条書きがすべて色付けされる
  for (const name of ["styles.css", "lp.css", "lp-base.css"]) {
    const css = fs.readFileSync(path.join(root, name), "utf8");
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
    const loose = selectors.filter((s) => /(^|\s)\.is-in\b/.test(s));
    assert.deepEqual(loose, [], `${name} の単独の .is-in：${loose.join(" / ")}`);
  }
});

test("ブログから製品紹介へのクリックと申込クリックは別集計。クエリや外部URLは送らない", () => {
  const { events, gtag } = recorder();
  const productLinks = ["/", "/nippo-app#comment-example", "/movie?t=59", "/kanoe-case#template", "/blog/nippo-comment", "https://example.org/movie"].map((href) => {
    const link = new FakeElement();
    const url = new URL(href, "https://hokokukakumei.com/");
    return Object.assign(link, { origin: url.origin, pathname: url.pathname, href: url.href });
  });
  setup({ productLinks, gtag });
  productLinks.forEach((link) => link.fire("click"));
  assert.deepEqual(events, ["/", "/nippo-app", "/movie", "/kanoe-case"].map((path) => [
    "event", "blog_product_click", { link_url: "https://hokokukakumei.com" + path },
  ]));
});

test("日報は操作したときだけ改行を含めてコピーし、拒否時は手動選択を案内する", async () => {
  const report = {
    button: new FakeElement(), sample: new FakeElement({ text: "1行目\n2行目💪" }), status: new FakeElement(),
  };
  report.button.hidden = true;
  setup({ report });
  assert.equal(report.button.hidden, true);
  const copied = [];
  const clipboard = { writeText: async (text) => { copied.push(text); } };
  setup({ report, clipboard });
  assert.equal(report.button.hidden, false);
  assert.deepEqual(copied, []);
  await report.button.listeners.click[0]();
  assert.deepEqual(copied, [report.sample.textContent]);
  assert.equal(report.status.textContent, "コピーしました");
  clipboard.writeText = async () => { throw new Error("NotAllowedError"); };
  await report.button.listeners.click[0]();
  assert.match(report.status.textContent, /選択してコピー/);
});

test("ひな形のダウンロードは template_download（ファイル名つき）。申し込みの数には入れない", () => {
  const ga = recorder();
  const vercel = recorder();
  const link = new FakeElement({ "data-download": "hikitsugisho-template-20261231.xlsx" });
  setup({ gtag: ga.gtag, va: vercel.va, downloadLinks: [link] });
  link.fire("click");
  assert.deepEqual(ga.events, [["event", "template_download", { file_name: "hikitsugisho-template-20261231.xlsx" }]]);
  assert.deepEqual(vercel.events, [["event", { name: "Template Download", data: { file: "hikitsugisho-template-20261231.xlsx", source: "(none)" } }]]);
});
