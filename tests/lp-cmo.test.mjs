// トップページ（index.html）が CMO AI 型（スキル cmo-style-lp の雛形）から崩れていないかを確かめるテスト
// 区切りを足し引きしたら EXPECTED_SECTIONS を、CTA 色を変えたら CTA_COLORS を、事例を実例に替えたら CASES_ARE_PLACEHOLDER を直す
// トップページだけが lp-base.css・lp.css を使う（用途別ページとブログは styles.css のまま）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// HTML のコメント（書き方のメモ）は確かめる対象から外す
const html = readFileSync(join(root, "index.html"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
const cssFiles = ["lp-base.css", "lp.css"];
const css = Object.fromEntries(cssFiles.map((name) => [name, readFileSync(join(root, name), "utf8")]));

// 区切りの順番（実物 → 仕組み → 機能 → 料金 → 事例・会社 → 質問 → 手順 → 締め）
const EXPECTED_SECTIONS = [
  "hero", "trust", "stats", "capacity", "screens", "problem", "compare", "movie", "workflow", "features",
  "cta-band", "strengths", "benefits", "price", "cases", "company", "faq", "steps", "final-cta",
];
// CTA 色（:root の --cta と --cta-deep の値。小文字で書く）。Liquid Glass Orange の焦がしオレンジのジェル（アプリの主ボタンと同じ色）
const CTA_COLORS = ["#c2410c", "#a8360a"];
// CTA 色を使ってよいセレクタ（この文字列で始まる）
const CTA_ALLOWED = [":root", ".btn-cta", ".mobile-cta"];
// 事例がまだ仮の活用例なら true
const CASES_ARE_PLACEHOLDER = true;

test("区切りの順番が決めた通り", () => {
  const order = [...html.matchAll(/<section\b[^>]*\bdata-section="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, EXPECTED_SECTIONS);
});

test("埋め忘れの {{ }} が無い", () => {
  const left = [...html.matchAll(/\{\{[^}]*\}\}/g)].map((m) => m[0]);
  assert.deepEqual(left.slice(0, 10), [], `残り ${left.length} か所`);
});

test("CTA 色は問い合わせボタンだけに使う", () => {
  const offenders = [];
  for (const [name, text] of Object.entries(css)) {
    const body = text.replace(/\/\*[\s\S]*?\*\//g, "");
    // 一番内側のルール（セレクタ { 宣言 }）を取り出す。@media の中も同じ形で拾える
    for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1].trim();
      const decl = m[2].toLowerCase();
      const usesCta = /var\(--cta/.test(decl) || CTA_COLORS.some((c) => decl.includes(c));
      if (!usesCta) continue;
      const selectors = selector.split(",").map((s) => s.trim());
      if (!selectors.every((s) => CTA_ALLOWED.some((a) => s.startsWith(a)))) offenders.push(`${name}: ${selector}`);
    }
  }
  assert.deepEqual(offenders, []);
  // HTML の style 属性でも使わない
  const inline = [...html.matchAll(/style="([^"]*)"/gi)].map((m) => m[1].toLowerCase());
  assert.ok(!inline.some((v) => v.includes("--cta") || CTA_COLORS.some((c) => v.includes(c))), "style 属性で CTA 色を使っている");
});

test("CTA_COLORS が lp-base.css の --cta・--cta-deep と同じ", () => {
  const rootRule = (css["lp-base.css"] || "").match(/:root\s*\{([^}]*)\}/);
  assert.ok(rootRule, "lp-base.css に :root が無い");
  const value = (name) => ((rootRule[1].match(new RegExp(`${name}:\\s*([^;]+);`)) || [])[1] || "").trim().toLowerCase();
  assert.ok(CTA_COLORS.includes(value("--cta")), `--cta が ${value("--cta")}（CTA_COLORS を直す）`);
  assert.ok(CTA_COLORS.includes(value("--cta-deep")), `--cta-deep が ${value("--cta-deep")}（CTA_COLORS を直す）`);
});

test("CTA は data-cta 付きで5か所以上、同じ URL", () => {
  const ctas = [...html.matchAll(/<a\b[^>]*class="[^"]*\bbtn-cta\b[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.ok(ctas.length >= 5, `CTA が ${ctas.length} 個`);
  for (const tag of ctas) assert.match(tag, /data-cta="[a-z-]+"/, tag);
  const urls = new Set(ctas.map((tag) => (tag.match(/href="([^"]+)"/) || [])[1]));
  assert.equal(urls.size, 1, `CTA の行き先が ${[...urls].join(" / ")}`);
});

test("事例が仮なら「活用例」と「準備中」の印がある", () => {
  const cases = (html.match(/<section\b[^>]*data-section="cases"[\s\S]*?<\/section>/) || [""])[0];
  if (CASES_ARE_PLACEHOLDER) {
    assert.match(cases, /data-placeholder/);
    assert.match(cases, /活用例/);
    assert.match(cases, /準備中/);
  } else {
    assert.doesNotMatch(cases, /data-placeholder|placeholder-tag/);
  }
});

test("画像に alt・width・height がある", () => {
  const missing = [...html.matchAll(/<img\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !/\balt="/.test(tag) || !/\bwidth="\d+"/.test(tag) || !/\bheight="\d+"/.test(tag));
  assert.deepEqual(missing, []);
});

test("動画は JS で始める（autoplay・ループ動画の src を書かない）", () => {
  assert.doesNotMatch(html, /<video\b[^>]*\bautoplay\b/);
  const loops = [...html.matchAll(/<video\b[^>]*>/g)].map((m) => m[0]).filter((tag) => !/\bcontrols\b/.test(tag));
  for (const tag of loops) {
    assert.match(tag, /\bmuted\b/);
    assert.match(tag, /\bplaysinline\b/);
    assert.match(tag, /preload="none"/);
    assert.doesNotMatch(tag, /\ssrc="/);
  }
  const movie = (html.match(/<video\b[^>]*class="movie-video"[^>]*>/) || [""])[0];
  if (movie) assert.doesNotMatch(movie, /\ssrc="/);
});

test("新しいタブで開くリンクに rel=noopener", () => {
  const bad = [...html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].map((m) => m[0]).filter((tag) => !/rel="[^"]*noopener/.test(tag));
  assert.deepEqual(bad, []);
});

test("h1 は1つ", () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
});

test("英語のラベルは10字以内", () => {
  const long = [...html.matchAll(/<p class="eyebrow[^"]*">([^<]+)<\/p>/g)].map((m) => m[1].trim()).filter((t) => t.length > 10);
  assert.deepEqual(long, []);
});

test("期間限定の割引は、すべて同じ期限の日時を持つ（使っていなければ何もしない）", () => {
  const marks = [...html.matchAll(/data-campaign(?:-section)?="([^"]+)"/g)].map((m) => m[1]);
  if (marks.length === 0) return;
  const unique = [...new Set(marks)];
  assert.equal(unique.length, 1, `期限が食い違っている: ${unique.join(" / ")}`);
  assert.match(unique[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?\+09:00$/, "期限は 2026-12-25T23:59:59+09:00 の形で書く");
  assert.ok(!Number.isNaN(Date.parse(unique[0])));
  assert.match(html, /<section\b[^>]*class="[^"]*\bis-campaign\b[^"]*"[^>]*data-campaign-section=/, "料金の区切りに is-campaign と data-campaign-section が無い");
});
