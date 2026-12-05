// トップページの動き（モーション）。考え方は docs/lp-plan.md の 7章、見た目は lp.css の「モーション」、動かすのは lp.js。
// 守ること：動きを減らす設定では動かさない・ファーストビューの文字と静止画を隠さない・JS が無くても読める・
// 見比べる見本と「次はこれ」の行き先が壊れていない
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeElement, recorder, fakeObserverClass } = require("./helpers/fake-dom.cjs");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const lpScript = fs.readFileSync(path.join(root, "lp.js"), "utf8");
const cssFiles = ["lp-base.css", "lp.css"].map((name) => [name, fs.readFileSync(path.join(root, name), "utf8")]);

const section = (name) => (html.match(new RegExp(`<section\\b[^>]*data-section="${name}"[\\s\\S]*?</section>`)) || [""])[0];
const strip = (text) => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

// CSS を宣言ごとに読み、外側の @media・@supports・セレクタの並び（stack）と一緒に渡す
function walkCss(text, onDeclaration) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const stack = [];
  let buffer = "";
  const flush = () => {
    const declaration = buffer.trim();
    buffer = "";
    if (!declaration || !declaration.includes(":")) return;
    const colon = declaration.indexOf(":");
    onDeclaration(declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim(), stack.slice());
  };
  for (const ch of css) {
    if (ch === "{") {
      stack.push(buffer.trim());
      buffer = "";
    } else if (ch === "}") {
      flush();
      stack.pop();
    } else if (ch === ";") {
      flush();
    } else {
      buffer += ch;
    }
  }
}

// キーフレームの名前 → 動かしているプロパティ
function keyframeProperties() {
  const map = new Map();
  for (const [, text] of cssFiles) {
    walkCss(text, (property, value, stack) => {
      const frames = stack.find((prelude) => prelude.startsWith("@keyframes"));
      if (!frames) return;
      const name = frames.replace("@keyframes", "").trim();
      if (!map.has(name)) map.set(name, new Set());
      map.get(name).add(property);
    });
  }
  return map;
}

test("CSS：animation はすべて「動きを減らす」でない人だけ。スクロールに合わせた動きは対応ブラウザだけ（@supports）", () => {
  const outside = [];
  const unsupported = [];
  for (const [name, text] of cssFiles) {
    walkCss(text, (property, value, stack) => {
      if (stack.some((prelude) => prelude.startsWith("@keyframes"))) return;
      if (!property.startsWith("animation")) return;
      if (/^none\b/.test(value)) return;
      const selector = stack[stack.length - 1];
      if (!stack.some((prelude) => /^@media\b/.test(prelude) && /prefers-reduced-motion:\s*no-preference/.test(prelude))) {
        outside.push(`${name}: ${selector} { ${property} }`);
      }
      if (/^animation-(timeline|range)/.test(property) && !stack.some((prelude) => /^@supports\s*\(animation-timeline/.test(prelude))) {
        unsupported.push(`${name}: ${selector} { ${property} }`);
      }
    });
  }
  assert.deepEqual(outside, []);
  assert.deepEqual(unsupported, []);
  // overflow: hidden の箱の中の view() は、ページでなくその箱のスクロールを見て止まる。中で動かす箱は clip にしておく
  const clipped = new Set();
  for (const [, text] of cssFiles) {
    walkCss(text, (property, value, stack) => {
      if (property !== "overflow" || value !== "clip") return;
      if (!stack.some((prelude) => /^@supports\s*\(animation-timeline: view\(\)\)/.test(prelude))) return;
      stack[stack.length - 1].split(",").forEach((selector) => clipped.add(selector.trim()));
    });
  }
  for (const box of [".compare-table", ".capacity-meter", ".marquee", ".cta-band", ".final-cta"]) {
    assert.ok(clipped.has(box), `${box} を overflow: clip にしていない`);
  }
  // 動きを減らす設定の人には、表示アニメーションでも隠さない
  const base = cssFiles.find(([name]) => name === "lp-base.css")[1];
  assert.match(base, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.js \.reveal,\s*\.js \.reveal\.is-in \{\s*opacity: 1;/);
});

test("ファーストビュー：見出し・説明文・画面の静止画の opacity を動かさず、スクロールで出す印も付けない", () => {
  const frames = keyframeProperties();
  const offenders = [];
  for (const [name, text] of cssFiles) {
    walkCss(text, (property, value, stack) => {
      if (property !== "animation" && property !== "animation-name") return;
      const selectors = (stack[stack.length - 1] || "").split(",").map((s) => s.trim());
      // 画面の後ろの光だまり（飾り）だけは、ふわっと出してよい
      const hero = selectors.filter((s) => /\.hero|\bh1\b|#hero-title/.test(s) && s !== ".hero-visual::before");
      if (!hero.length) return;
      for (const token of value.split(/[\s,]+/)) {
        if (frames.has(token) && frames.get(token).has("opacity")) offenders.push(`${name}: ${hero.join(", ")} → ${token}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
  const hero = section("hero");
  assert.ok(hero.length > 0);
  assert.doesNotMatch(hero, /\breveal\b|data-play/, "ファーストビューに、スクロールで出す・見えたら動かす印を付けない");
});

// セレクタ → そこで使うキーフレームの名前
function animationsBySelector() {
  const frames = keyframeProperties();
  const map = new Map();
  for (const [name, text] of cssFiles) {
    walkCss(text, (property, value, stack) => {
      if (property !== "animation" && property !== "animation-name") return;
      if (stack.some((prelude) => prelude.startsWith("@keyframes"))) return;
      const names = value.split(/[\s,]+/).filter((token) => frames.has(token));
      for (const selector of (stack[stack.length - 1] || "").split(",").map((s) => s.trim())) {
        map.set(selector, [...(map.get(selector) || []), ...names.map((n) => ({ file: name, name: n, stack }))]);
      }
    });
  }
  return { map, frames };
}

test("ファーストビューと CTA の動きは合成できるプロパティだけ（background-size・background-position・stroke を動かさない）", () => {
  const { map, frames } = animationsBySelector();
  const compositable = new Set(["opacity", "transform", "translate", "scale", "rotate"]);
  const checked = [];
  for (const [selector, uses] of map) {
    if (!/\.hero|\.btn-cta|\.mobile-cta/.test(selector)) continue;
    for (const use of uses) {
      checked.push(`${selector} → ${use.name}`);
      const props = [...frames.get(use.name)].filter((p) => p !== "offset");
      for (const prop of props) assert.ok(compositable.has(prop), `${selector} の ${use.name} が ${prop} を動かしている`);
    }
  }
  assert.ok(checked.length >= 8, checked.join("\n"));
});

test("CTA の光：最初の1回とマウスを乗せたときで、キーフレームの名前も光の帯（::before・::after）も分ける", () => {
  const { map } = animationsBySelector();
  const names = (selector) => (map.get(selector) || []).map((use) => use.name);
  const hover = names(".btn-cta:hover::after");
  const intro = [...names(".hero-actions .btn-cta::before"), ...names(".mobile-cta.is-visible .btn-cta::before")];
  assert.deepEqual(hover, ["m-shine"]);
  assert.deepEqual(intro, ["m-shine-in", "m-shine-in"]);
  // 同じ要素（::before）にマウスの光を付けない・最初の光を ::after に付けない
  for (const [selector, uses] of map) {
    if (!/\.btn-cta/.test(selector)) continue;
    for (const use of uses) {
      if (use.name === "m-shine") assert.match(selector, /:hover::after$/, selector);
      if (use.name === "m-shine-in") assert.match(selector, /::before$/, selector);
    }
  }
});

test("印刷：見えるまで隠す指定・スクロール連動の動きは @media screen の中だけ（印刷・PDF で消えない）", () => {
  const outside = [];
  for (const [name, text] of cssFiles) {
    walkCss(text, (property, value, stack) => {
      if (stack.some((prelude) => prelude.startsWith("@keyframes"))) return;
      const selector = stack[stack.length - 1] || "";
      const hides = (property === "opacity" && /^0(\.0+)?$/.test(value)) || (property === "visibility" && value === "hidden");
      const armed = /is-armed|\.js \.reveal/.test(selector) && hides;
      const scrollLinked = /^animation-timeline/.test(property);
      if (!armed && !scrollLinked) return;
      if (!stack.some((prelude) => /^@media\b[^{]*\bscreen\b/.test(prelude))) outside.push(`${name}: ${selector} { ${property}: ${value} }`);
    });
  }
  assert.deepEqual(outside, []);
  // 押印の数字・札・カノエくんは、印（is-armed）で隠す（印刷では is-armed のままでも見える）
  const lp = cssFiles.find(([name]) => name === "lp.css")[1];
  for (const selector of [".plan.is-armed:not(.is-play) .plan-price b", ".formula.is-armed:not(.is-play) > li", ".cta-band-chara.is-armed:not(.is-play)"]) {
    assert.ok(lp.includes(selector), selector);
  }
});

test("見比べる見本：JS が無くても両方読め、まだの2人はファーストビューの画面と同じ名前", () => {
  const compare = section("compare");
  const demo = compare.match(/<div class="line-vs[^"]*" data-line-vs>[\s\S]*?<p class="visual-note">/);
  assert.ok(demo, "#compare に見比べる見本がない");
  const block = demo[0];
  assert.match(block, /data-mode="line" aria-pressed="true"/);
  assert.match(block, /data-mode="hk" aria-pressed="false"/);
  // 2つのパネルが HTML にあり、どちらも hidden・inert で隠していない（隠すのは lp.js）
  assert.match(block, /<div class="line-vs-panel is-active" data-panel="line">/);
  assert.match(block, /<div class="line-vs-panel" data-panel="hk">/);
  assert.doesNotMatch(block, /\s(hidden|inert)[\s>=]/);
  const yet = [...block.matchAll(/<li class="is-yet"><span class="sr-only">まだ：<\/span>([^<]+)<\/li>/g)].map((m) => m[1]);
  const heroAlt = section("hero").match(/<img\b[^>]*alt="([^"]*まだの[^"]*)"/)[1];
  const heroYet = heroAlt.match(/まだの(.+?)の2人/)[1].split("・");
  assert.deepEqual(yet, heroYet);
  assert.match(strip(block), /既読 3/);
});

function lpDom({ observer = false, lists = {}, selectors = {} } = {}) {
  const observers = [];
  const appended = [];
  const makeElement = (tag) => {
    const element = new FakeElement();
    element.tagName = tag;
    element.children = [];
    element.style = { setProperty() {} };
    element.appendChild = (child) => element.children.push(child);
    element.append = (...children) => children.forEach((child) => element.children.push(child));
    element.insertBefore = (child) => element.children.unshift(child);
    return element;
  };
  const sent = recorder();
  const window = {
    scrollY: 0,
    addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: () => 0,
    clearTimeout() {},
    location: { search: "" },
    gtag: sent.gtag,
  };
  if (observer) window.IntersectionObserver = fakeObserverClass(observers);
  const document = {
    body: { appendChild: (child) => appended.push(child) },
    createElement: makeElement,
    querySelector: (selector) => selectors[selector] || null,
    querySelectorAll: (selector) => lists[selector] || [],
    getElementById: (id) => selectors[`#${id}`] || null,
    addEventListener() {},
    readyState: "complete",
  };
  const context = { window, document, URLSearchParams, Date, location: { hash: "" } };
  if (observer) context.IntersectionObserver = window.IntersectionObserver; // lp.js は window. を付けずに呼ぶ
  vm.runInNewContext(lpScript, context);
  return { observers, appended, sent };
}

test("lp.js：見比べる見本は押した方を aria-pressed で示し、見ていない方は inert。切り替えたら compare_demo を送る", () => {
  const buttons = ["line", "hk"].map((mode) => new FakeElement({ "data-mode": mode, "aria-pressed": String(mode === "line") }));
  const panels = ["line", "hk"].map((mode) => new FakeElement({ "data-panel": mode }));
  const demo = new FakeElement();
  demo.lists = { "[data-mode]": buttons, "[data-panel]": panels };
  const page = lpDom({ lists: { "[data-line-vs]": [demo] } });

  assert.ok(demo.classes.has("is-ready"));
  assert.deepEqual(buttons.map((b) => b.getAttribute("aria-pressed")), ["true", "false"]);
  assert.ok(panels[0].classes.has("is-active"));
  assert.equal(panels[0].hasAttribute("inert"), false);
  assert.equal(panels[1].hasAttribute("inert"), true);

  buttons[1].fire("click");
  assert.deepEqual(buttons.map((b) => b.getAttribute("aria-pressed")), ["false", "true"]);
  assert.equal(panels[0].hasAttribute("inert"), true);
  assert.equal(panels[1].hasAttribute("inert"), false);
  assert.ok(panels[1].classes.has("is-active"));
  buttons[1].fire("click"); // 同じボタンをもう一度押しても数えない
  buttons[0].fire("click");
  assert.deepEqual(page.sent.events, [
    ["event", "compare_demo", { compare_mode: "hk" }],
    ["event", "compare_demo", { compare_mode: "line" }],
  ]);
});

test("lp.js：IntersectionObserver が無いときは目次も吹き出しの影も作らず、押印する数字は最初から出す", () => {
  const plays = [new FakeElement(), new FakeElement()];
  const flow = new FakeElement();
  const core = new FakeElement();
  flow.selectors = { ".flow-core": core };
  flow.animate = () => ({ finished: Promise.resolve() });
  flow.appendChild = () => assert.fail("吹き出しの影を作った");
  const selectors = { ".hero": new FakeElement(), ".workflow .flow": flow };
  const page = lpDom({ lists: { "[data-play]": plays }, selectors });
  assert.ok(plays.every((element) => element.classes.has("is-play")));
  assert.ok(plays.every((element) => !element.classes.has("is-armed")), "隠す印を付けない");
  assert.deepEqual(page.appended, [], "目次を作らない");

  // IntersectionObserver があるときは、目次を作り、数字は見えるまで隠して（is-armed）見えたら押印する
  const later = [new FakeElement()];
  const withObserver = lpDom({ observer: true, lists: { "[data-play]": later }, selectors: { ".hero": new FakeElement() } });
  assert.equal(withObserver.appended.length, 1);
  const nav = withObserver.appended[0];
  assert.equal(nav.className, "chapter-nav");
  assert.equal(nav.getAttribute("aria-label"), "このページの目次");
  assert.equal(nav.children[0].children.length, 8);
  assert.ok(later[0].classes.has("is-armed"));
  assert.equal(later[0].classes.has("is-play"), false);
  const playObserver = withObserver.observers.find((o) => o.targets.includes(later[0]));
  playObserver.emit([[later[0], true]]);
  assert.ok(later[0].classes.has("is-play"));
});

test("「次はこれ」・機能の札・「次は◯◯を見る」の行き先がそろっている（最後のタブは最初へ戻る）", () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const teasers = [...html.matchAll(/<(a|button) class="next-teaser[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.ok(teasers.length >= 3);
  for (const tag of teasers) {
    const href = (tag.match(/href="#([^"]+)"/) || [])[1];
    if (href) assert.ok(ids.has(href), `#${href} がない`);
    else assert.match(tag, /data-movie-open[^>]*aria-controls="movie-dialog"/, "リンクでないものは説明動画を開くボタン");
  }
  // タブの順番（aria-controls）と「次は◯◯を見る」の行き先
  const panels = [...html.matchAll(/role="tab"[^>]*aria-controls="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(panels.length, 6);
  const nexts = [...html.matchAll(/<a class="feature-next" href="#([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(nexts, [...panels.slice(1), panels[0]]);
  for (const panel of panels) {
    const block = html.match(new RegExp(`<div class="tab-panel" id="${panel}"[\\s\\S]*?<a class="feature-next" href="#([^"]+)">`));
    assert.ok(block, `${panel} に「次は◯◯を見る」がない`);
  }
  // ファーストビューの機能の札は、機能のタブへのリンク
  const tags = section("hero").match(/<ul class="hero-tags"[\s\S]*?<\/ul>/)[0];
  const targets = [...tags.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  assert.equal(targets.length, 4);
  for (const target of targets) assert.ok(panels.includes(target), target);
});

test("lp.js：タブへのページ内リンクを押すと、そのタブを開いてタブの並びを見せる（タブの切り替えとしては数えない）", () => {
  const tabs = ["feature-bulletin", "feature-task"].map(
    (id, i) => new FakeElement({ role: "tab", "aria-controls": id, "aria-selected": String(i === 0) })
  );
  tabs.forEach((tab) => {
    tab.click = () => tab.fire("click");
  });
  const panels = Object.fromEntries(tabs.map((tab) => [`#${tab.getAttribute("aria-controls")}`, new FakeElement()]));
  const list = new FakeElement();
  list.style = { setProperty() {} };
  list.insertBefore = () => {};
  const tabsRoot = new FakeElement();
  tabsRoot.lists = { '[role="tab"]': tabs };
  tabsRoot.selectors = { '[role="tablist"]': list };
  let scrolled = 0;
  tabsRoot.scrollIntoView = () => {
    scrolled += 1;
  };
  const link = new FakeElement({ href: "#feature-task" });
  const page = lpDom({
    lists: { "[data-tabs]": [tabsRoot], 'a[href^="#"]': [link], '[data-tabs] [role="tab"]': tabs },
    selectors: panels,
  });
  assert.ok(list.classes.has("has-glider"));
  assert.equal(panels["#feature-task"].hidden, true);
  // Cmd・Ctrl・Shift・Alt を押しながら・中ボタンは、ブラウザに任せる（新しいタブで開ける）
  for (const extra of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    const passed = link.fire("click", { button: 0, ...extra });
    assert.equal(passed.defaultPrevented, false, JSON.stringify(extra));
  }
  assert.equal(tabs[1].getAttribute("aria-selected"), "false");
  assert.equal(scrolled, 0);
  const event = link.fire("click", { button: 0 });
  assert.equal(event.defaultPrevented, true);
  assert.equal(tabs[1].getAttribute("aria-selected"), "true");
  assert.equal(panels["#feature-task"].hidden, false);
  assert.equal(panels["#feature-bulletin"].hidden, true);
  assert.ok(panels["#feature-task"].classes.has("is-entering"), "右のタブなので右から入る");
  assert.equal(panels["#feature-task"].classes.has("is-back"), false);
  assert.equal(scrolled, 1);
  // feature_tab_select はタブそのものを押したときだけ（札・リンクから開いた分を足さない）
  assert.deepEqual(page.sent.events, []);
  tabs[0].fire("click");
  assert.deepEqual(page.sent.events, [["event", "feature_tab_select", { feature_tab: "bulletin" }]]);
});

test("lp.js：animate() の .finished が無いブラウザでも止まらない（.finished は whenFinished の中だけで使う）", () => {
  const code = lpScript.replace(/^\s*\/\/.*$/gm, ""); // コメントの行は数えない
  const uses = [...code.matchAll(/\.finished\b/g)].length;
  const inHelper = (code.match(/const whenFinished = [\s\S]*?\n {2}\};/) || [""])[0];
  assert.ok(inHelper.includes("typeof animation.finished.then"), "whenFinished が .finished を確かめていない");
  assert.equal(uses, [...inHelper.matchAll(/\.finished\b/g)].length, "whenFinished の外で .finished を使っている");
});
