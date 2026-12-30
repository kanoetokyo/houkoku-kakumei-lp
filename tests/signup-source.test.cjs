// 「無料ではじめる」のリンクに来た元を付ける signup-source.js。値の形はアプリの申し込み画面が受け付けるものに合わせる
// （アプリのリポの src/lib/tenant/signup-visit.ts。合わない値はアプリ側で空になる）。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { memoryStorage } = require("./helpers/fake-dom.cjs");

const root = path.join(__dirname, "..");
const script = fs.readFileSync(path.join(root, "signup-source.js"), "utf8");
const SIGNUP_URL = "https://app.hokokukakumei.com/signup";

function open({ pathname = "/", search = "", referrer = "", sessionStorage = memoryStorage() } = {}) {
  const listeners = {};
  const document = { referrer, addEventListener: (type, handler, capture) => { assert.equal(capture, true); listeners[type] = handler; } };
  vm.runInNewContext(script, { window: { location: { pathname, search }, sessionStorage }, document, URL, URLSearchParams });
  const press = (href, position, type = "click") => {
    const link = { href, getAttribute: () => position };
    listeners[type]({ target: { closest: () => link } });
    return link.href;
  };
  return { press, listeners, sessionStorage };
}
const query = (href) => Object.fromEntries(new URL(href).searchParams);

test("検索から記事に来て、別のページで押しても、最初のページと前のサイトの名前が付く", () => {
  const tab = memoryStorage();
  const article = open({ pathname: "/blog/hikitsugi", referrer: "https://www.google.com/search?q=secret", sessionStorage: tab });
  assert.deepEqual(query(article.press(SIGNUP_URL, "blog-inline")), { from: "/blog/hikitsugi", first: "/blog/hikitsugi", ref: "www.google.com", at: "blog-inline" });
  const page = open({ pathname: "/nippo-app", referrer: "https://hokokukakumei.com/blog/hikitsugi", sessionStorage: tab });
  const href = page.press(SIGNUP_URL, "hero", "auxclick");
  assert.deepEqual(query(href), { from: "/nippo-app", first: "/blog/hikitsugi", ref: "www.google.com", at: "hero" });
  assert.equal(page.press(href, "hero", "contextmenu"), href, "2回押しても同じ");
  assert.doesNotMatch(href, /secret/);
});

test("広告などの印（utm_source）つきで来たら、そこからを新しい来訪とする", () => {
  const tab = memoryStorage();
  open({ pathname: "/blog", sessionStorage: tab });
  const ad = open({ pathname: "/", search: "?utm_source=Note&utm_medium=referral", referrer: "https://note.com/x", sessionStorage: tab });
  assert.deepEqual(query(ad.press(SIGNUP_URL, "hero")), { from: "/", first: "/", ref: "note.com", src: "note", at: "hero" });
});

test("申し込み以外のリンク・リンクでない所は変えない。sessionStorage が使えなくても動く", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const page = open({ pathname: "/shanai-sns", sessionStorage: blocked });
  for (const href of ["https://app.hokokukakumei.com/login", "https://app.hokokukakumei.com.example.com/signup", "https://hokokukakumei.com/blog"]) {
    assert.equal(page.press(href, "hero"), href);
  }
  page.listeners.click({ target: { closest: () => null } });
  page.listeners.click({ target: {} });
  assert.deepEqual(query(page.press(SIGNUP_URL, null)), { from: "/shanai-sns", first: "/shanai-sns" });
});

test("申し込みボタンのあるページはすべて signup-source.js を読み込む", () => {
  const pages = fs.readdirSync(root).filter((name) => name.endsWith(".html")).map((name) => [name, fs.readFileSync(path.join(root, name), "utf8")]);
  pages.push(["ブログ", require("../api/_lib/blog/pages").renderMessagePage({ title: "テスト", message: "テスト" })]);
  for (const [name, html] of pages) {
    if (!html.includes(SIGNUP_URL)) continue;
    assert.match(html, /<script src="\.?\/signup-source\.js" defer><\/script>/, name);
  }
});
