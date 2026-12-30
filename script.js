// 用途別ページ・導入事例・動画とブログの共通スクリプト。トップページ（index.html）は lp.js を使う。
(() => {
  "use strict";

  const supportsObserver = typeof window.IntersectionObserver === "function";

  // アクセス解析（Vercel Web Analytics）。UTMの集計画面は上位プラン限定なので、
  // utm_source 付きの流入はカスタムイベントで送り、同じタブの間は申し込み・LINEのクリックにも付ける。
  const track = (name, data) => {
    if (typeof window.va === "function") window.va("event", { name, data });
  };
  // Meta広告の成果計測（meta-pixel.js が読み込まれているときだけ送る）。
  const trackMeta = (name, data) => {
    if (typeof window.fbq === "function") window.fbq("track", name, data);
  };
  const clip = (value) => String(value).slice(0, 100);
  // Google アナリティクス（GA4）。gtag は head で定義している（本番のドメイン以外では送信しない）。
  // パラメータ名は GA4 のカスタム定義（cta_position / faq_question / section_id）と合わせる。
  const gaEvent = (name, params) => {
    if (typeof window.gtag === "function") window.gtag("event", name, params);
  };
  const textOf = (element) => clip(String((element && element.textContent) || "").replace(/\s+/g, " ").trim());
  // プライベートブラウズなどで sessionStorage が使えなくても、計測以外は動かす。
  const session = (use) => {
    try {
      return use(window.sessionStorage);
    } catch (error) {
      return null;
    }
  };
  let source = session((storage) => storage.getItem("hk-source")) || "";
  const params = new URLSearchParams((window.location && window.location.search) || "");
  if (params.get("utm_source")) {
    source = clip(params.get("utm_source"));
    track("UTM Landing", { source, campaign: clip(params.get("utm_campaign") || "") });
    session((storage) => storage.setItem("hk-source", source));
  }
  // 主な行動「無料ではじめる」（アプリの /signup）。トップページの lp.js と同じ名前で送る。
  // Metaピクセルは「無料ではじめる」を Lead、LINE での相談を Contact で数える。
  document.querySelectorAll("[data-cta]").forEach((link) => {
    link.addEventListener("click", () => {
      const position = link.getAttribute("data-cta");
      track("Signup Click", { position, source: source || "(none)" });
      // GA4 ではキーイベント（成果）として数える。
      gaEvent("signup_click", { cta_position: position });
      trackMeta("Lead", { content_name: "無料ではじめる", content_category: position });
    });
  });
  document.querySelectorAll("[data-line-cta]").forEach((link) => {
    link.addEventListener("click", () => {
      const position = link.getAttribute("data-line-cta");
      track("LINE Click", { position, source: source || "(none)" });
      gaEvent("line_click", { cta_position: position });
      trackMeta("Contact", { content_name: "LINE相談", content_category: position });
    });
  });

  // 記事で配るひな形（Excel）を押した回数。file_name は GA4 の「ファイル名」にそのまま入る。
  document.querySelectorAll("[data-download]").forEach((link) => {
    link.addEventListener("click", () => {
      const fileName = link.getAttribute("data-download");
      track("Template Download", { file: fileName, source: source || "(none)" });
      gaEvent("template_download", { file_name: fileName });
    });
  });

  // 記事から製品の説明へ進んだ回数。申し込みボタン・外部リンク・検索パラメータは含めない。
  document.querySelectorAll("article.post .post-body a, article.post .post-cta-link, article.post .post-author-link a").forEach((link) => {
    if (!/^\/(?:nippo-app|shanai-sns|movie|kanoe-case)?$/.test(link.pathname) || link.origin !== window.location.origin) return;
    link.addEventListener("click", () => {
      gaEvent("blog_product_click", { link_url: link.origin + link.pathname });
    });
  });

  // クリップボードが使えない場合も原文は選択できる。
  const copyReport = document.querySelector("[data-copy-report]");
  if (copyReport && navigator.clipboard?.writeText) {
    copyReport.hidden = false;
    copyReport.addEventListener("click", async () => {
      const status = document.querySelector("#template [role=status]");
      try {
        await navigator.clipboard.writeText(document.querySelector("#report-text").textContent);
        status.textContent = "コピーしました";
      } catch {
        status.textContent = "上の3行を選択してコピーしてください";
      }
    });
  }

  // よくある質問を開いたら、どの質問かを送る（閉じたときは送らない）。
  document.querySelectorAll(".faq-list details").forEach((item) => {
    item.addEventListener("toggle", () => {
      if (!item.open) return;
      gaEvent("faq_open", { faq_question: textOf(item.querySelector("summary")) });
    });
  });

  // どの章まで読まれたか。ページの主な章が1秒以上画面に入っていたら、章ごとに1回だけ送る
  // （ページ内リンクのなめらかなスクロールで通り過ぎただけの章は数えない）。
  const sections = document.querySelectorAll("main > section[id]");
  if (supportsObserver && sections.length) {
    const SECTION_DWELL_MS = 1000;
    const timers = new Map();
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const section = entry.target;
          if (entry.isIntersecting) {
            if (timers.has(section)) return;
            timers.set(
              section,
              window.setTimeout(() => {
                gaEvent("section_view", { section_id: section.id });
                sectionObserver.unobserve(section);
              }, SECTION_DWELL_MS)
            );
          } else if (timers.has(section)) {
            window.clearTimeout(timers.get(section));
            timers.delete(section);
          }
        });
      },
      { rootMargin: "0px 0px -40% 0px", threshold: 0 }
    );
    sections.forEach((section) => sectionObserver.observe(section));
  }

  // 表示アニメーション。IntersectionObserver が使えない環境では最初から表示する。
  const revealTargets = document.querySelectorAll(".reveal");
  if (!supportsObserver) {
    revealTargets.forEach((element) => element.classList.add("is-in"));
  } else {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-in");
          revealObserver.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    revealTargets.forEach((element) => revealObserver.observe(element));
  }

  // スクロールしたらヘッダーに区切り線を出す。
  const header = document.querySelector("[data-header]");
  if (header) {
    const updateHeader = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
  }

  // スマホ固定の「無料ではじめる」は、ヒーローと最後のCTAが見えていない間だけ出す。
  const mobileCta = document.querySelector("[data-mobile-cta]");
  const heroCta = document.querySelector("[data-hero-cta]");
  const finalCta = document.querySelector("[data-final-cta]");
  if (mobileCta && heroCta && finalCta) {
    if (!supportsObserver) {
      mobileCta.classList.add("is-visible");
    } else {
      const visible = new Map([
        [heroCta, true],
        [finalCta, false],
      ]);
      const ctaObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => visible.set(entry.target, entry.isIntersecting));
        const show = !visible.get(heroCta) && !visible.get(finalCta);
        mobileCta.classList.toggle("is-visible", show);
      });
      ctaObserver.observe(heroCta);
      ctaObserver.observe(finalCta);
    }
  }
})();
