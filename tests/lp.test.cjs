const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "script.js"), "utf8");
const LINE_URL = "https://lin.ee/RuumZrp";

function attributes(tag) {
  const result = {};
  for (const match of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) result[match[1]] = match[2];
  return result;
}

test("LINEの問い合わせ導線がすべて同じURLを新しいタブで開く", () => {
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((m) => attributes(m[0]));
  const lineLinks = anchors.filter((a) => a.href && a.href.includes("lin.ee"));
  assert.ok(lineLinks.length >= 7, "ヘッダー・ヒーロー・実際の画面の章・料金・最終CTA・固定ボタン・フッターに置く");
  for (const link of lineLinks) {
    assert.equal(link.href, LINE_URL);
    assert.equal(link.target, "_blank");
    assert.match(link.rel, /noopener/);
  }
  const placements = lineLinks.map((a) => a["data-line-cta"]).filter(Boolean);
  for (const place of ["header", "hero", "movie", "flow", "price", "final", "sticky", "footer"]) assert.ok(placements.includes(place), place);
});

test("フォームと送信APIへの依存が残っていない", () => {
  assert.doesNotMatch(html, /<form\b/);
  assert.doesNotMatch(html, /\/api\//);
  assert.ok(!fs.existsSync(path.join(root, "api", "demo.js")));
});

test("ページ内で参照するローカル画像・ファイルがすべて存在する", () => {
  const refs = [...html.matchAll(/(?:src|href)="\.\/([^"#?]+)"/g)].map((m) => m[1]);
  // srcset / imagesrcset は「パス 幅w, パス 幅w」の並びなので、1件ずつに分ける。
  for (const m of html.matchAll(/(?:srcset|imagesrcset|data-animated-src)="([^"]+)"/g)) {
    for (const candidate of m[1].split(",")) refs.push(candidate.trim().split(/\s+/)[0].replace(/^\.\//, ""));
  }
  assert.ok(refs.length > 10);
  for (const ref of new Set(refs)) {
    assert.ok(fs.existsSync(path.join(root, ref)), `${ref} がない`);
  }
  const og = html.match(/property="og:image" content="https:\/\/hokokukakumei\.com\/([^"]+)"/)[1];
  assert.ok(fs.existsSync(path.join(root, og)), og);
});

test("見出し・画像・ページ内リンクの構造が保たれている", () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  // h1 にはサービス名を含める（小見出しの帯と大見出しを1つの h1 にまとめている）
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, "");
  assert.match(h1, /グループLINEの次に使う業務連絡アプリ/);
  assert.match(h1, /報告革命/);
  assert.match(h1, /まだ確認していない人が名前で分かる/);
  for (const img of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(img[0], /\balt="/, `alt がない: ${img[0].slice(0, 80)}`);
    assert.match(img[0], /\bwidth="\d+"\s+height="\d+"/, `寸法がない: ${img[0].slice(0, 80)}`);
  }
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const hash of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(hash[1]), `#${hash[1]} の行き先がない`);
  for (const use of html.matchAll(/<use href="#([^"]+)"/g)) assert.ok(ids.has(use[1]), `#${use[1]} のアイコンがない`);
});

test("構造化データが料金と問い合わせ先に一致する", () => {
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const graph = JSON.parse(json)["@graph"];
  const software = graph.find((item) => item["@type"] === "SoftwareApplication");
  const organization = graph.find((item) => item["@type"] === "Organization");
  assert.equal(software.offers.price, "550");
  assert.equal(software.offers.priceCurrency, "JPY");
  assert.match(software.operatingSystem, /iOS/);
  assert.match(software.operatingSystem, /Android/);
  assert.equal(organization.contactPoint.url, LINE_URL);
  assert.match(html, /550<\/b>/);
  for (const feature of ["スマホへの通知（掲示板の確認依頼・タスク・DMなど。種類ごとにオン・オフ）", "二段階認証"]) {
    assert.ok(software.featureList.includes(feature), feature);
  }
});

test("章の並びと id が原稿（2026-11-29）どおりで、外した章が残っていない", () => {
  const ids = [...html.matchAll(/<section\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, [
    "top", "movie", "problem", "timing", "concept", "compare", "flow", "how", "privacy",
    "video", "cases", "price", "steps", "faq", "contact", "reading",
  ]);
  // 導入実績の帯は id なしでヒーローの次に置く
  assert.match(html, /<\/section>\s*<!-- 導入実績 -->\s*<section class="proof" aria-label="導入実績">/);
  // 「アプリ」の章（#app）はなくし、ストアへのリンクは「はじめ方」へ移した
  assert.doesNotMatch(html, /id="app"/);
  const steps = html.match(/<section class="section steps" id="steps"[\s\S]*?<\/section>/)[0];
  assert.match(steps, /apps\.apple\.com\/jp\/app\/%E5%A0%B1%E5%91%8A%E9%9D%A9%E5%91%BD\/id6804531486/);
  assert.match(steps, /play\.google\.com\/store\/apps\/details\?id=jp\.co\.kanoe\.houkokukakumei/);
  // 外した文言
  for (const removed of ["いつまでLINEで？", "ちょっと大げさ", "LINE以上、", "LINEはプライベートに。", "LINEで問い合わせる"]) {
    assert.ok(!html.includes(removed), removed);
  }
  // よくある質問は15問
  assert.equal((html.match(/<summary>/g) || []).length, 15);
});

test("ヒーローは掲示板の画面を出し、先読み（preload）と srcset が同じ画像を指す", () => {
  const hero = html.match(/<section class="hero" id="top"[\s\S]*?<\/section>/)[0];
  const img = hero.match(/<img\b[^>]*fetchpriority="high"[^>]*>/)[0];
  const attrs = attributes(img);
  assert.equal(attrs.src, "./assets/screens/flow-bulletin-hero.webp");
  assert.equal(attrs.srcset, "./assets/screens/flow-bulletin-hero-600.webp 600w, ./assets/screens/flow-bulletin-hero.webp 780w");
  const preload = attributes(html.match(/<link\s+rel="preload"[\s\S]*?\/>/)[0]);
  assert.equal(preload.href, attrs.src);
  assert.equal(preload.imagesrcset, attrs.srcset);
  assert.equal(preload.imagesizes, attrs.sizes);
  // 通知の札はアプリが実際に送る文面（スマホの通知には本文を出さない）
  assert.match(hero, /<p class="push-text">掲示板の確認依頼があります<\/p>/);
});

test("業種タブとパネルが対応し、最初のパネルだけ表示する", () => {
  const tabs = [...html.matchAll(/<button\b[^>]*role="tab"[^>]*>/g)].map((m) => attributes(m[0]));
  assert.equal(tabs.length, 6);
  tabs.forEach((tab, index) => {
    const panel = html.match(new RegExp(`<div class="case-panel" id="${tab["aria-controls"]}"[^>]*>`));
    assert.ok(panel, tab["aria-controls"]);
    assert.equal(/\bhidden\b/.test(panel[0]), index !== 0);
    assert.equal(tab["aria-selected"], String(index === 0));
  });
});

// script.js をそのまま実行するための最小限のDOM。
class FakeElement {
  constructor(attrs = {}) {
    this.attrs = new Map(Object.entries(attrs));
    this.listeners = {};
    this.classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this.classes.add(n)),
      remove: (...names) => names.forEach((n) => this.classes.delete(n)),
      contains: (name) => this.classes.has(name),
      toggle: (name, force = !this.classes.has(name)) => {
        if (force) this.classes.add(name);
        else this.classes.delete(name);
        return force;
      },
    };
    this.hidden = false;
    this.tabIndex = 0;
    this.focused = false;
    this.children = [];
    this.textContent = attrs.text || "";
    this.open = false;
    this.id = attrs.id || "";
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  removeAttribute(name) {
    this.attrs.delete(name);
  }
  addEventListener(type, handler) {
    (this.listeners[type] ||= []).push(handler);
  }
  fire(type, extra = {}) {
    const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    (this.listeners[type] || []).forEach((handler) => handler(event));
    return event;
  }
  querySelectorAll(selector) {
    return selector === '[role="tab"]' ? this.children : [];
  }
  querySelector(selector) {
    return (this.selectors || {})[selector] || null;
  }
  focus() {
    this.focused = true;
  }
  scrollIntoView() {}
}

function setup({ observer, search = "", sessionStorage, va, gtag, fbq, stamp, video, movie, narrow = false, media, reduceMotion = false, readyState = "loading" } = {}) {
  const names = ["seitai", "nail", "hair"];
  const labels = { seitai: "整体・マッサージ", nail: "ネイルサロン", hair: "美容室" };
  const tabs = names.map((name, i) => new FakeElement({ role: "tab", "aria-controls": `case-${name}`, "aria-selected": String(i === 0), text: labels[name] }));
  const panels = Object.fromEntries(names.map((name, i) => {
    const panel = new FakeElement({ id: `case-${name}` });
    panel.hidden = i !== 0;
    return [`case-${name}`, panel];
  }));
  const tabList = new FakeElement();
  tabList.children = tabs;
  const reveals = [new FakeElement(), new FakeElement()];
  const lineLinks = ["hero", "sticky"].map((place) => new FakeElement({ "data-line-cta": place }));
  const faqs = ["LINEと何が違うのですか？", "パソコンがなくても使えますか？"].map((question) => {
    const item = new FakeElement();
    item.selectors = { summary: new FakeElement({ text: `\n  ${question}  ` }) };
    return item;
  });
  const sections = ["problem", "timing", "price"].map((id) => new FakeElement({ id }));
  const nodes = {
    "[data-header]": new FakeElement(),
    "[data-mobile-cta]": new FakeElement(),
    "[data-hero-cta]": new FakeElement(),
    "[data-final-cta]": new FakeElement(),
    "[data-case-tabs]": tabList,
    "[data-animated-src]": stamp || null,
  };
  const windowListeners = {};
  const timers = new Map();
  let timerId = 0;
  const observers = [];
  const window = {
    scrollY: 0,
    addEventListener(type, handler) {
      (windowListeners[type] ||= []).push(handler);
    },
    matchMedia: (query) => (media && query.includes("max-width: 767px") ? media : { matches: (reduceMotion && query.includes("reduce")) || (narrow && query.includes("max-width: 767px")) }),
    setTimeout: (handler) => {
      timerId += 1;
      timers.set(timerId, handler);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
    location: { search },
    sessionStorage,
    va,
    gtag,
    fbq,
  };
  if (observer) {
    window.IntersectionObserver = class {
      constructor(callback) {
        this.callback = callback;
        this.targets = [];
        observers.push(this);
      }
      observe(target) {
        this.targets.push(target);
      }
      unobserve() {}
      emit(entries) {
        this.callback(entries.map(([target, isIntersecting]) => ({ target, isIntersecting })));
      }
    };
  }
  const document = {
    querySelector: (selector) => nodes[selector] || null,
    querySelectorAll: (selector) =>
      ({
        ".reveal": reveals,
        "[data-line-cta]": lineLinks,
        ".faq-list details": faqs,
        "main > section[id]": sections,
        "[data-youtube]": video ? [video] : [],
        "[data-movie]": movie ? [movie] : [],
      })[selector] || [],
    getElementById: (id) => panels[id] || null,
    createElement: (tag) => new FakeElement({ tag }),
    readyState,
  };
  vm.runInNewContext(script, { window, document, IntersectionObserver: window.IntersectionObserver, URLSearchParams });
  const runTimers = () => {
    const pending = [...timers.values()];
    timers.clear();
    pending.forEach((handler) => handler());
  };
  return { tabs, panels, nodes, reveals, observers, lineLinks, faqs, sections, windowListeners, runTimers };
}

function gaRecorder() {
  const events = [];
  return { events, gtag: (...args) => events.push(JSON.parse(JSON.stringify(args))) };
}

function recorder() {
  const events = [];
  // vm 側で作ったオブジェクトはプロトタイプが違うので、JSONで写してから比べる。
  return { events, va: (type, payload) => events.push(JSON.parse(JSON.stringify([type, payload]))) };
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

test("アクセス解析は、LPとブログの両方でスタブ→解析スクリプト→script.jsの順に読み込む", () => {
  const { renderMessagePage } = require("../api/_lib/blog/pages");
  const blog = renderMessagePage({ title: "テスト", message: "テスト" });
  for (const [name, page, own] of [["LP", html, "./script.js"], ["ブログ", blog, "/script.js"]]) {
    const stub = page.indexOf("window.va = window.va ||");
    const insights = page.indexOf('<script src="/_vercel/insights/script.js" defer></script>');
    const main = page.indexOf(`<script src="${own}" defer></script>`);
    assert.ok(stub > 0 && insights > stub && main > insights, name);
  }
});

test("utm_source 付きで来たら流入を送り、同じタブのLINEクリックに流入元と場所を付ける", () => {
  const { events, va } = recorder();
  const storage = memoryStorage();
  const { lineLinks } = setup({ search: "?utm_source=note&utm_medium=referral&utm_campaign=intro_202611", sessionStorage: storage, va });
  assert.deepEqual(events, [["event", { name: "UTM Landing", data: { source: "note", campaign: "intro_202611" } }]]);
  assert.equal(storage.data.get("hk-source"), "note");

  lineLinks[1].fire("click");
  assert.deepEqual(events[1], ["event", { name: "LINE Click", data: { position: "sticky", source: "note" } }]);

  // 別のページに移っても、同じタブなら流入元を覚えている。流入イベントは二重に送らない。
  const next = recorder();
  const again = setup({ sessionStorage: storage, va: next.va });
  again.lineLinks[0].fire("click");
  assert.deepEqual(next.events, [["event", { name: "LINE Click", data: { position: "hero", source: "note" } }]]);
});

test("UTMなし・sessionStorageが使えない・解析スクリプトがない環境でも動く", () => {
  const { events, va } = recorder();
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const { lineLinks } = setup({ search: "?utm_source=instagram", sessionStorage: blocked, va });
  lineLinks[0].fire("click");
  assert.deepEqual(events.map(([, e]) => [e.name, e.data.source]), [["UTM Landing", "instagram"], ["LINE Click", "instagram"]]);

  const plain = recorder();
  setup({ va: plain.va }).lineLinks[0].fire("click");
  assert.deepEqual(plain.events, [["event", { name: "LINE Click", data: { position: "hero", source: "(none)" } }]]);

  assert.doesNotThrow(() => setup({ search: "?utm_source=note" }).lineLinks[0].fire("click"));
});

test("Metaピクセルは、LPとブログの両方で script.js より前に読み込み、本番のドメインだけで PageView を送る", () => {
  const { renderMessagePage } = require("../api/_lib/blog/pages");
  const blog = renderMessagePage({ title: "テスト", message: "テスト" });
  for (const [name, page, pixel, own] of [["LP", html, "./meta-pixel.js", "./script.js"], ["ブログ", blog, "/meta-pixel.js", "/script.js"]]) {
    const tag = page.indexOf(`<script src="${pixel}" defer></script>`);
    const main = page.indexOf(`<script src="${own}" defer></script>`);
    assert.ok(tag > 0 && main > tag, name);
    assert.match(page, /Meta Platforms, Inc\. の計測タグ/, `${name} に外部送信の表記がない`);
  }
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
  const calls = live.window.fbq.queue.map((args) => [...args]);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [["init", "2124222891542582"], ["track", "PageView"]]);
  assert.equal(live.inserted[0].src, "https://connect.facebook.net/en_US/fbevents.js");
  assert.equal(live.inserted[0].async, true);
  // ローカル・プレビューでは読み込まない。
  for (const host of ["localhost", "houkoku-kakumei-lp-git-main-kanoe.vercel.app"]) {
    const other = run(host);
    assert.equal(other.window.fbq, undefined, host);
    assert.equal(other.inserted.length, 0, host);
  }
});

test("LINEボタンを押すと、Metaピクセルに Lead（押した場所つき）を送る。ピクセルがなくても動く", () => {
  const sent = [];
  const fbq = (...args) => sent.push(JSON.parse(JSON.stringify(args)));
  const { lineLinks } = setup({ fbq });
  lineLinks[1].fire("click");
  assert.deepEqual(sent, [["track", "Lead", { content_name: "LINE問い合わせ", content_category: "sticky" }]]);
  assert.doesNotThrow(() => setup().lineLinks[0].fire("click"));
});

test("タブのクリックと矢印キーで表示する業種が切り替わる", () => {
  const { tabs, panels } = setup();
  tabs[1].fire("click");
  assert.equal(tabs[1].getAttribute("aria-selected"), "true");
  assert.equal(tabs[0].getAttribute("aria-selected"), "false");
  assert.equal(panels["case-nail"].hidden, false);
  assert.equal(panels["case-seitai"].hidden, true);
  assert.equal(tabs[0].tabIndex, -1);

  const event = tabs[1].fire("keydown", { key: "ArrowRight" });
  assert.ok(event.defaultPrevented);
  assert.equal(panels["case-hair"].hidden, false);
  assert.ok(tabs[2].focused);

  tabs[2].fire("keydown", { key: "ArrowRight" });
  assert.equal(panels["case-seitai"].hidden, false, "最後から先頭へ戻る");
  tabs[0].fire("keydown", { key: "End" });
  assert.equal(panels["case-hair"].hidden, false);
});

test("IntersectionObserver がない環境でも内容と固定ボタンを表示する", () => {
  const { reveals, nodes } = setup();
  assert.ok(reveals.every((el) => el.classes.has("is-in")));
  assert.ok(nodes["[data-mobile-cta]"].classes.has("is-visible"));
});

test("固定のLINEボタンはヒーローと最後のCTAが見えない間だけ出す", () => {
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
  ctaObserver.emit([[nodes["[data-hero-cta]"], true]]);
  assert.equal(cta.classes.has("is-visible"), false);
});

test("GA4：LINEボタンのクリックを line_click（押した場所つき）で送る", () => {
  const ga = gaRecorder();
  const { lineLinks } = setup({ gtag: ga.gtag });
  lineLinks[0].fire("click");
  lineLinks[1].fire("click");
  assert.deepEqual(ga.events, [
    ["event", "line_click", { cta_position: "hero" }],
    ["event", "line_click", { cta_position: "sticky" }],
  ]);
});

test("GA4：業種タブの切り替えとFAQを開いたときに、どれかを送る", () => {
  const ga = gaRecorder();
  const { tabs, faqs } = setup({ gtag: ga.gtag });
  tabs[1].fire("click");
  faqs[0].open = true;
  faqs[0].fire("toggle");
  faqs[0].open = false;
  faqs[0].fire("toggle");
  assert.deepEqual(ga.events, [
    ["event", "case_tab_select", { case_industry: "ネイルサロン" }],
    ["event", "faq_open", { faq_question: "LINEと何が違うのですか？" }],
  ]);
});

test("GA4：主な章が1秒以上画面に入っていたら section_view を送り、通り過ぎただけの章は送らない", () => {
  const ga = gaRecorder();
  const { observers, sections, runTimers } = setup({ gtag: ga.gtag, observer: true });
  const sectionObserver = observers.find((o) => o.targets.includes(sections[0]));
  assert.ok(sectionObserver);
  // problem は留まる。timing は入ってすぐ出る（スクロールで通過）。
  sectionObserver.emit([[sections[0], true], [sections[1], true]]);
  sectionObserver.emit([[sections[1], false]]);
  assert.deepEqual(ga.events, [], "入った瞬間には送らない");
  runTimers();
  assert.deepEqual(ga.events, [["event", "section_view", { section_id: "problem" }]]);
});

test("GA4：gtag がない環境（解析が読み込まれない）でも動く", () => {
  const { lineLinks, tabs, faqs } = setup();
  assert.doesNotThrow(() => {
    lineLinks[0].fire("click");
    tabs[1].fire("click");
    faqs[0].open = true;
    faqs[0].fire("toggle");
  });
});

test("GA4のタグは本番のドメインだけで読み込み、LPとブログで同じ測定IDを使う", () => {
  const { renderMessagePage } = require("../api/_lib/blog/pages");
  const blog = renderMessagePage({ title: "テスト", message: "テスト" });
  for (const [name, page] of [["LP", html], ["ブログ", blog]]) {
    assert.match(page, /gtag\/js\?id=G-C5X5KD0WKV/, name);
    assert.match(page, /gtag\("config", "G-C5X5KD0WKV"\)/, name);
    assert.match(page, /location\.hostname === "hokokukakumei\.com"/, name);
    // gtag は script.js より先に定義する（クリックの計測が gtag を呼ぶため）
    assert.ok(page.indexOf("function gtag()") < page.indexOf("script.js"), name);
  }
});

test("構造化データのFAQが、ページに見えている質問と答えに一致する", () => {
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const faqPage = JSON.parse(json)["@graph"].find((item) => item["@type"] === "FAQPage");
  const strip = (text) => text.replace(/<[^>]+>/g, "").trim();
  const visible = [...html.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)].map((m) => [strip(m[1]), strip(m[2])]);
  assert.ok(visible.length >= 8);
  assert.deepEqual(faqPage.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
});

test("SEO：タイトル・説明文・canonical・www の転送・llms.txt がそろっている", () => {
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.match(title, /業務連絡/);
  // 「報告革命」で検索されたときに見つけてもらえるよう、サービス名はタイトルの先頭に置く
  assert.match(title, /^報告革命｜/);
  const description = html.match(/<meta name="description" content="([^"]+)"/)[1];
  assert.ok(description.length >= 70 && description.length <= 130, `説明文は ${description.length} 文字`);
  assert.match(description, /^報告革命（ほうこくかくめい）は/);
  assert.match(html, /<link rel="canonical" href="https:\/\/hokokukakumei\.com\/" \/>/);
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  // www と Vercel の本番用URL（vercel.app）は、トップ（/）とそれ以外の両方を本ドメインへ転送する
  // （/:path* だけではトップが転送されなかった。vercel.app で同じページが見えると、検索での評価が2つのURLに分かれる）
  for (const host of ["www.hokokukakumei.com", "houkoku-kakumei-lp.vercel.app"]) {
    const rules = config.redirects.filter((r) => r.has && r.has.some((h) => h.type === "host" && h.value === host));
    assert.deepEqual(rules.map((r) => [r.source, r.destination, r.permanent]), [
      ["/", "https://hokokukakumei.com/", true],
      ["/:path+", "https://hokokukakumei.com/:path+", true],
    ], host);
  }
  const llms = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
  assert.match(llms, /^# 報告革命/);
  assert.match(llms, /https:\/\/lin\.ee\/RuumZrp/);
});

test("ヒーローのスタンプは読み込み後に動く版へ差し替え、動きを減らす設定では静止画のまま", () => {
  const still = "./assets/stamp-kanoe-sugoi-still.webp";
  const animated = "./assets/stamp-kanoe-sugoi.webp";
  const make = () => new FakeElement({ src: still, "data-animated-src": animated });

  const normal = make();
  const { windowListeners } = setup({ stamp: normal });
  assert.equal(normal.getAttribute("src"), still, "読み込み前は静止画");
  windowListeners.load.forEach((handler) => handler());
  assert.equal(normal.getAttribute("src"), animated);

  const reduced = make();
  const result = setup({ stamp: reduced, reduceMotion: true });
  assert.equal(result.windowListeners.load, undefined);
  assert.equal(reduced.getAttribute("src"), still);

  const late = make();
  setup({ stamp: late, readyState: "complete" });
  assert.equal(late.getAttribute("src"), animated, "読み込み後に実行されたらすぐ差し替える");

  for (const file of [still, animated]) assert.ok(fs.existsSync(path.join(root, file)), file);
  assert.match(html, /data-animated-src="\.\/assets\/stamp-kanoe-sugoi\.webp"/);
});

test("Webフォント（Google Fonts）は読み込まず、端末の文字を使う（表示を止めるCSSと文字の差し替えをなくす）", () => {
  const { renderMessagePage } = require("../api/_lib/blog/pages");
  const blog = renderMessagePage({ title: "テスト", message: "テスト" });
  for (const [name, page] of [["LP", html], ["ブログ", blog]]) {
    assert.doesNotMatch(page, /fonts\.googleapis\.com|fonts\.gstatic\.com/, name);
  }
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(css, /font-family: "Hiragino Sans"/);
});

test("動画は押すまでYouTubeを読み込まず、押すと18:54（報告革命の場面）から再生してGA4に送る", () => {
  const ga = gaRecorder();
  const frame = new FakeElement({ "data-youtube": "Fr8tt8u1sz8", "data-start": "1134", "data-title": "テスト動画" });
  const button = new FakeElement();
  frame.selectors = { ".video-play": button };
  frame.replaceChildren = (...nodes) => {
    frame.children = nodes;
  };
  setup({ gtag: ga.gtag, video: frame });
  assert.equal(frame.children.length, 0, "押す前は iframe がない");
  button.fire("click");
  const iframe = frame.children[0];
  assert.equal(iframe.getAttribute("tag"), "iframe");
  assert.equal(
    iframe.getAttribute("src"),
    "https://www.youtube-nocookie.com/embed/Fr8tt8u1sz8?start=1134&autoplay=1&rel=0&playsinline=1"
  );
  assert.equal(iframe.getAttribute("title"), "テスト動画");
  assert.deepEqual(ga.events, [["event", "video_play", { video_id: "Fr8tt8u1sz8", video_start: 1134 }]]);
});

test("LPの動画：18:54から始まる設定と場面の表示、構造化データの場面（Clip）がそろっている", () => {
  assert.match(html, /data-youtube="Fr8tt8u1sz8" data-start="1134"/);
  assert.match(html, /18:54〜25:26/);
  assert.match(html, /watch\?v=Fr8tt8u1sz8&amp;t=1134s/);
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const video = JSON.parse(json)["@graph"].find((item) => item["@type"] === "VideoObject");
  assert.equal(video.embedUrl, "https://www.youtube.com/embed/Fr8tt8u1sz8");
  assert.deepEqual(video.hasPart.map((c) => [c.name, c.startOffset, c.endOffset]), [["社内SNSアプリ「報告革命」", 1134, 1526]]);
});

test("CSS・JSにはキャッシュ期間を付けない（HTMLだけ新しくなり、古いCSS・JSと組み合わさるのを防ぐ）", () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  for (const rule of config.headers) {
    const cache = rule.headers.find((h) => h.key.toLowerCase() === "cache-control");
    if (!cache) continue;
    assert.doesNotMatch(rule.source, /\.css|\.js|script|styles/, `${rule.source} に Cache-Control がある`);
  }
});

test("CSS：スクロール表示の印（.is-in）を、ほかの部品の色付けに単独で使わない", () => {
  // .is-in はスクロールで表示された要素に付く。`.is-in li` のように書くと、表示された章の箇条書きがすべて色付けされる。
  const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
  const loose = selectors.filter((s) => /(^|\s)\.is-in\b/.test(s));
  assert.deepEqual(loose, [], `単独の .is-in：${loose.join(" / ")}`);
});

test("実際の画面の章：画像一覧・掲示板・タスク・期限切れのお知らせ・ノウハウの画面がそろい、遅れて読み込み、架空の名前に置き換えた旨を書く", () => {
  const section = html.match(/<section class="section flow" id="flow"[\s\S]*?<\/section>/);
  assert.ok(section, "#flow の章がない");
  const body = section[0];
  for (const name of ["flow-gallery-pc", "flow-gallery", "flow-bulletin", "flow-task", "flow-overdue", "flow-knowledge-pc", "flow-knowledge"]) {
    const img = body.match(new RegExp(`<img\\b[^>]*src="\\./assets/screens/${name}\\.webp"[^>]*>`));
    assert.ok(img, `${name} の画面がない`);
    assert.match(img[0], /loading="lazy"/, `${name} は遅れて読み込む`);
  }
  for (const id of ["flow-gather", "flow-tell", "flow-keep"]) assert.match(body, new RegExp(`id="${id}"`));
  assert.match(body, /人名・お客様名などは、架空のものに置き換えています。/);
  assert.match(html, /<a href="#flow">実際の画面<\/a>/);
  assert.match(html, /「実際の画面で見る」のアプリ画面は、株式会社カノエで使っている画面です/);
});

test("1分の動画：導入実績の帯のすぐ下に置き、押すまで読み込まず、縦型・横長の動画とポスターがそろっている", () => {
  assert.match(html, /<section class="proof" aria-label="導入実績">[\s\S]*?<\/section>\s*<!-- 1分の動画[^>]*-->\s*<section class="section movie" id="movie"/);
  const section = html.match(/<section class="section movie" id="movie"[\s\S]*?<\/section>/)[0];
  const video = section.match(/<video\b[^>]*>/)[0];
  assert.match(video, /preload="none"/);
  assert.match(video, /playsinline/);
  const frame = attributes(section.match(/<div\s+class="movie-frame"[\s\S]*?>/)[0]);
  for (const key of ["data-wide-src", "data-wide-poster", "data-tall-src", "data-tall-poster"]) {
    assert.ok(frame[key], key);
    assert.ok(fs.existsSync(path.join(root, frame[key].replace(/^\.\//, ""))), `${frame[key]} がない`);
  }
  // LP に置く動画は軽くする（1本 12MB まで）
  for (const key of ["data-wide-src", "data-tall-src"]) {
    const size = fs.statSync(path.join(root, frame[key].replace(/^\.\//, ""))).size;
    assert.ok(size < 12 * 1024 * 1024, `${frame[key]} が重い（${size}バイト）`);
  }
  assert.match(section, /data-line-cta="movie"/);
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const movie = JSON.parse(json)["@graph"].find((item) => item["@id"] === "https://hokokukakumei.com/#video-1min");
  assert.equal(movie["@type"], "VideoObject");
  assert.equal(movie.duration, "PT59S");
  for (const url of [movie.contentUrl, movie.thumbnailUrl]) {
    assert.ok(fs.existsSync(path.join(root, url.replace("https://hokokukakumei.com/", ""))), url);
  }
});

function movieFrame() {
  const frame = new FakeElement({
    "data-movie": "",
    "data-kind": "wide",
    "data-wide-src": "./assets/movie/intro-1min-wide.mp4",
    "data-wide-poster": "./assets/movie/intro-1min-wide.jpg",
    "data-tall-src": "./assets/movie/intro-1min-tall.mp4",
    "data-tall-poster": "./assets/movie/intro-1min-tall.jpg",
  });
  const video = new FakeElement({ src: "./assets/movie/intro-1min-wide.mp4", controls: "" });
  video.plays = 0;
  video.play = () => {
    video.plays += 1;
    return { catch() {} };
  };
  const button = new FakeElement();
  button.hidden = true;
  frame.selectors = { video, ".movie-play": button };
  return { frame, video, button };
}

test("1分の動画：広い画面は横長。押すと操作バーを出して再生し、再生と最後まで見たことをGA4に送る", () => {
  const ga = gaRecorder();
  const { frame, video, button } = movieFrame();
  setup({ gtag: ga.gtag, movie: frame });
  assert.equal(video.getAttribute("src"), "./assets/movie/intro-1min-wide.mp4");
  assert.equal(video.getAttribute("poster"), "./assets/movie/intro-1min-wide.jpg");
  assert.equal(frame.getAttribute("data-kind"), "wide");
  assert.equal(button.hidden, false, "再生ボタンを出す");
  assert.equal(video.getAttribute("controls"), null, "押す前は操作バーを隠す");
  button.fire("click");
  assert.equal(button.hidden, true);
  assert.equal(video.getAttribute("controls"), "");
  assert.equal(video.plays, 1);
  video.fire("play");
  video.fire("pause");
  video.fire("play");
  video.fire("ended");
  assert.deepEqual(ga.events, [
    ["event", "video_play", { video_id: "1min_wide", video_start: 0 }],
    ["event", "video_complete", { video_id: "1min_wide" }],
  ]);
});

test("1分の動画：スマホの幅では縦型の動画とポスターに切り替える", () => {
  const ga = gaRecorder();
  const { frame, video } = movieFrame();
  setup({ gtag: ga.gtag, movie: frame, narrow: true });
  assert.equal(video.getAttribute("src"), "./assets/movie/intro-1min-tall.mp4");
  assert.equal(video.getAttribute("poster"), "./assets/movie/intro-1min-tall.jpg");
  assert.equal(frame.getAttribute("data-kind"), "tall");
  video.fire("play");
  assert.deepEqual(ga.events, [["event", "video_play", { video_id: "1min_tall", video_start: 0 }]]);
});

test("1分の動画：再生する前に画面の幅が変わったら縦型・横長を選び直し、再生した後は変えない", () => {
  const ga = gaRecorder();
  const { frame, video } = movieFrame();
  const media = { matches: false, handlers: [], addEventListener(type, handler) { this.handlers.push(handler); } };
  setup({ gtag: ga.gtag, movie: frame, media });
  assert.equal(frame.getAttribute("data-kind"), "wide");
  media.matches = true;
  media.handlers.forEach((handler) => handler());
  assert.equal(frame.getAttribute("data-kind"), "tall");
  assert.equal(video.getAttribute("src"), "./assets/movie/intro-1min-tall.mp4");
  video.fire("play");
  media.matches = false;
  media.handlers.forEach((handler) => handler());
  assert.equal(video.getAttribute("src"), "./assets/movie/intro-1min-tall.mp4", "再生中は差し替えない");
  assert.deepEqual(ga.events, [["event", "video_play", { video_id: "1min_tall", video_start: 0 }]]);
});
