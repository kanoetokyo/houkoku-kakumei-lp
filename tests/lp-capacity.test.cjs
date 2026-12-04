// トップページの「0円で使える目安」（#capacity）。5GB は数字の帯で大きく出さず、使い方の例と計算で見せる。
// 前提（写真1枚 約0.6MB・1年365日・5GB＝5,120MB）は index.html の注記・lp.js と同じ。
// 写真の大きさは、アプリで送られた写真の平均（2026-12-04 に本番の添付で確かめた：jpg の平均 625KB・中央値 598KB）。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeElement } = require("./helpers/fake-dom.cjs");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const lpScript = fs.readFileSync(path.join(root, "lp.js"), "utf8");

const FREE_MB = 5 * 1024; // アプリの src/lib/plans.ts の FREE_STORAGE_BYTES（5×1024³）と同じ
const PHOTO_MB = 0.6;
const DAYS = 365;
const perYear = (people, photos = 1) => people * photos * PHOTO_MB * DAYS;

const section = (name) => (html.match(new RegExp(`<section\\b[^>]*data-section="${name}"[\\s\\S]*?</section>`)) || [""])[0];
const strip = (text) => text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

test("数字の帯：5GB は大きな数字にせず、注記の小さい文字で書く", () => {
  const stats = section("stats");
  assert.match(stats, /<dl class="stats-grid stats-grid-2">/);
  assert.doesNotMatch(stats, /<b>5<\/b>\s*<small>GB<\/small>/);
  assert.match(strip(stats.match(/<p class="stats-note">[\s\S]*?<\/p>/)[0]), /保存容量は会社で5GBまで/);
});

test("使い方の例：カードの数字が注記の前提（写真1枚 約0.6MB・365日）から計算した値と合う", () => {
  const capacity = section("capacity");
  const cases = [...capacity.matchAll(/<li class="capacity-case[\s\S]*?<\/p>\s*<\/li>/g)].map((m) => m[0]);
  assert.equal(cases.length, 3);

  // CASE 1：スタッフ7人・毎日写真1枚 → 3年以上
  assert.match(cases[0], /スタッフ7人/);
  assert.ok(FREE_MB / perYear(7) >= 3);
  assert.match(cases[0], /<b>3<\/b>年以上/);

  // CASE 2：2年間使えるのはスタッフ11人まで（12人では2年に届かない）
  const maxPeople = Math.floor(FREE_MB / (perYear(1) * 2));
  assert.equal(maxPeople, 11);
  assert.match(cases[1], new RegExp(`<b>${maxPeople}</b>人まで`));

  // CASE 3：スタッフ20人・毎日写真1枚 → 1年以上
  assert.match(cases[2], /スタッフ20人/);
  assert.ok(FREE_MB / perYear(20) >= 1);
  assert.match(cases[2], /<b>1<\/b>年以上/);

  // メーターの1年分の幅と「1年で約◯GB」
  const expected = [[7, 30, "1.5"], [11, 47, "2.4"], [20, 86, "4.3"]];
  expected.forEach(([people, width, gb], i) => {
    assert.equal(Math.round((perYear(people) / FREE_MB) * 100), width, `${people}人の幅`);
    assert.equal((perYear(people) / 1024).toFixed(1), gb, `${people}人の1年分`);
    assert.match(cases[i], new RegExp(`capacity-w${width}`));
    assert.match(cases[i], new RegExp(`1年で約${gb.replace(".", "\\.")}GB`));
  });
  for (const width of [30, 47, 86]) {
    assert.match(fs.readFileSync(path.join(root, "lp.css"), "utf8"), new RegExp(`\\.capacity-w${width} \\{\\s*width: ${width}%;`));
  }

  // 前提の注記と、lp.js の計算の数字がそろっている
  const footnote = strip(capacity.match(/<p class="capacity-footnote[\s\S]*?<\/p>/)[0]);
  for (const fact of ["約0.6MB", "1年365日", "同じ5GBに数えます", "今までのデータは消えず"]) assert.ok(footnote.includes(fact), fact);
  assert.match(lpScript, /const FREE_MB = 5 \* 1024;/);
  assert.match(lpScript, /const PHOTO_MB = 0\.6;/);
  assert.match(lpScript, /const DAYS_PER_YEAR = 365;/);
  assert.match(lpScript, /const PRO_GB_PER_SEAT = 10;/);
  assert.doesNotMatch(capacity, /ずっと無料/);
});

test("計算：JS があるときだけ出し、人数と写真の枚数から使える期間・1年分・プロの容量を出す", () => {
  const people = new FakeElement({ value: "7" });
  people.value = "7";
  const choices = ["1", "2", "3", "5"].map((value, i) => {
    const choice = new FakeElement();
    choice.value = value;
    choice.checked = i === 0;
    return choice;
  });
  const out = new FakeElement();
  const years = new FakeElement();
  const bar = new FakeElement();
  bar.style = {};
  const usage = new FakeElement();
  const pro = new FakeElement();
  const calc = new FakeElement();
  calc.hidden = true;
  calc.selectors = {
    "[data-calc-people]": people,
    "[data-calc-people-out]": out,
    "[data-calc-years]": years,
    "[data-calc-bar]": bar,
    "[data-calc-usage]": usage,
    "[data-calc-pro]": pro,
  };
  calc.lists = { "[data-calc-photos]": choices };

  const window = {
    scrollY: 0,
    addEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: () => 0,
    clearTimeout() {},
    location: { search: "", hostname: "localhost" },
  };
  const document = {
    querySelector: (selector) => (selector === "[data-capacity-calc]" ? calc : null),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  vm.runInNewContext(lpScript, { window, document, URLSearchParams, Date });

  assert.equal(calc.hidden, false);
  assert.equal(out.textContent, "7人");
  assert.equal(people.getAttribute("aria-valuetext"), "7人");
  assert.equal(years.textContent, "約3年4か月");
  assert.equal(usage.textContent, "1年で約1.5GB（5GBの30%）");
  assert.match(bar.style.width, /^29\.9\d*%$/);
  assert.match(pro.textContent, /7人なら70GB/);

  const pick = (count, photos) => {
    people.value = String(count);
    people.fire("input");
    choices.forEach((choice) => {
      choice.checked = choice.value === String(photos);
    });
    choices.find((choice) => choice.checked).fire("change");
  };

  // 2年使えるのは11人まで（カードの CASE 2 と同じ）
  pick(11, 1);
  assert.equal(years.textContent, "約2年1か月");
  pick(12, 1);
  assert.equal(years.textContent, "約1年11か月");

  // 写真が多いと1年たたずに届く。メーターは100%で止める
  pick(20, 3);
  assert.equal(years.textContent, "約4か月");
  assert.equal(usage.textContent, "1年で約13GB（1年たたずに5GBに届きます）");
  assert.equal(bar.style.width, "100%");
  assert.match(pro.textContent, /20人なら200GB/);

  // 長いときは「10年以上」、少ないときは MB で出す
  pick(1, 1);
  assert.equal(years.textContent, "10年以上");
  assert.equal(usage.textContent, "1年で約220MB（5GBの4%）");

  // 範囲の外の値は1〜50人に収める
  pick(80, 5);
  assert.equal(out.textContent, "50人");
  assert.equal(years.textContent, "約1か月");
});

test("計算の欄は最初 hidden（JS が無いときは出さない）で、入力に名前が付いている", () => {
  const capacity = section("capacity");
  assert.match(capacity, /<div class="capacity-calc reveal" data-capacity-calc hidden>/);
  assert.match(capacity, /<label for="calc-people">スタッフの人数<\/label>/);
  assert.match(capacity, /<input id="calc-people" type="range" min="1" max="50"/);
  assert.match(capacity, /<fieldset class="capacity-field">\s*<legend>1人が1日に付ける写真<\/legend>/);
  assert.match(capacity, /aria-live="polite"/);
});
