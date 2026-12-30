// 「無料ではじめる」（アプリの申し込み画面 /signup）へ進むときに、どのページから来たかをリンクに付ける。
// アプリは申し込み画面を開いた1回ごとに、来た元とどこまで進んだかを残す（アプリのリポの docs/signup-funnel.md）。
//   from=押したページ  first=このタブで最初に開いたページ  ref=その前のサイトの名前  src=utm_source  at=ボタンの場所（data-cta）
// Cookie は使わず、このタブの間だけ覚える。検索した語・URL の ? より後ろ・個人の情報は付けない。
// HTML のリンクは https://app.hokokukakumei.com/signup のままにして、押したときにだけ付ける。
(() => {
  "use strict";

  const SIGNUP = /^https:\/\/app\.hokokukakumei\.com\/signup(?:[?#]|$)/;
  const KEY = "hk-landing";
  const params = new URLSearchParams(window.location.search || "");
  const pathOf = (path) => (path || "/").toLowerCase().slice(0, 120);

  const landing = { first: pathOf(window.location.pathname), ref: "", src: (params.get("utm_source") || "").toLowerCase().slice(0, 60) };
  try {
    landing.ref = document.referrer ? new URL(document.referrer).hostname.toLowerCase().slice(0, 100) : "";
  } catch (error) {
    landing.ref = "";
  }
  let current = landing;
  // プライベートブラウズなどで sessionStorage が使えないときは、今のページだけで付ける
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(KEY) || "null");
    // 途中で広告などの印つきのリンクから入り直したら、そこからを新しい来訪とする
    if (saved && saved.first && !landing.src) current = saved;
    else window.sessionStorage.setItem(KEY, JSON.stringify(landing));
  } catch (error) {
    current = landing;
  }

  const addSource = (event) => {
    const link = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!link || !SIGNUP.test(link.href)) return;
    const url = new URL(link.href);
    const values = { from: pathOf(window.location.pathname), first: current.first, ref: current.ref, src: current.src, at: link.getAttribute("data-cta") || "" };
    Object.keys(values).forEach((name) => {
      if (values[name]) url.searchParams.set(name, values[name]);
    });
    link.href = url.href;
  };
  // 普通に押す・ホイールで押す・右クリックから新しいタブで開く、のどれでも付ける
  ["click", "auxclick", "contextmenu"].forEach((type) => document.addEventListener(type, addSource, true));
})();
