(() => {
  "use strict";

  const supportsObserver = typeof window.IntersectionObserver === "function";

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

  // 期間限定の割引（data-campaign="期限の日時"）。期限を過ぎたら隠し、料金の打ち消し線（is-campaign）を外す。
  // 終わったら HTML から消すが、消すまでのあいだも期限後に古い割引を見せないための仕組み。
  const isOver = (value) => {
    const until = Date.parse(value || "");
    return !isNaN(until) && Date.now() > until;
  };
  document.querySelectorAll("[data-campaign]").forEach((element) => {
    if (isOver(element.getAttribute("data-campaign"))) element.hidden = true;
  });
  document.querySelectorAll("[data-campaign-section]").forEach((element) => {
    if (isOver(element.getAttribute("data-campaign-section"))) element.classList.remove("is-campaign");
  });

  // スクロールしたらヘッダーに区切り線を出す。
  const header = document.querySelector("[data-header]");
  if (header) {
    const updateHeader = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
  }

  // スマホの画面下の固定 CTA は、ファーストビューと締めの CTA が見えていない間だけ出す。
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

  // スマホのメニュー。リンクを押したら閉じる。Esc でも閉じる。
  const menuToggle = document.querySelector("[data-menu-toggle]");
  const menu = document.querySelector("[data-menu]");
  if (menuToggle && menu) {
    const label = menuToggle.querySelector(".sr-only");
    const setOpen = (open) => {
      menu.hidden = !open;
      menuToggle.setAttribute("aria-expanded", String(open));
      if (label) label.textContent = open ? "メニューを閉じる" : "メニューを開く";
    };
    menuToggle.addEventListener("click", () => setOpen(menu.hidden));
    menu.addEventListener("click", (event) => {
      if (event.target.closest("a")) setOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !menu.hidden) {
        setOpen(false);
        menuToggle.focus();
      }
    });
  }

  // 機能のタブ。矢印・Home・Endキーでも切り替えられる。JS が無いときはパネルがすべて並んで見える。
  document.querySelectorAll("[data-tabs]").forEach((root) => {
    const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
    const panelOf = (tab) => document.getElementById(tab.getAttribute("aria-controls"));
    const select = (tab, focus) => {
      tabs.forEach((item) => {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
        const panel = panelOf(item);
        if (panel) panel.hidden = !selected;
      });
      if (focus) tab.focus();
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => select(tab, false));
      tab.addEventListener("keydown", (event) => {
        const keys = {
          ArrowRight: tabs[(index + 1) % tabs.length],
          ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length],
          Home: tabs[0],
          End: tabs[tabs.length - 1],
        };
        const next = keys[event.key];
        if (!next) return;
        event.preventDefault();
        select(next, true);
      });
    });
    // /#estimate のようにパネルへ直接来たときは、そのタブを開く
    const openFromHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const tab = tabs.find((item) => item.getAttribute("aria-controls") === id);
      if (tab) select(tab, false);
    };
    select(tabs.find((tab) => tab.getAttribute("aria-selected") === "true") || tabs[0], false);
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
  });

  // 無音ループ動画（ファーストビュー・機能タブで共通）。[data-loop-video] の中の <video> と一時停止ボタンを動かす。
  // 書き方はスキルの references/video-guide.md「LP への載せ方」。
  // - 静止画を先に出し、動画は後から重ねる。autoplay は HTML に書かず、ここで始める
  // - 動きを減らす設定の人には動画を読み込まない。再生を断られた環境（iPhone の省電力モードなど）では静止画のまま
  // - 25% 以上見えている間だけ再生し、外れたら止める。タブで隠れたパネル（hidden）の動画は読み込みも再生もしない
  // - 一時停止ボタンで止めたら、スクロールやタブの切り替えで戻っても止めたまま
  const loopRoots = document.querySelectorAll("[data-loop-video]");
  if (loopRoots.length && supportsObserver && typeof window.matchMedia === "function") {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const narrow = window.matchMedia("(max-width: 767px)");
    const onChange = (query, listener) => {
      if (typeof query.addEventListener === "function") query.addEventListener("change", listener);
      else if (typeof query.addListener === "function") query.addListener(listener);
    };
    const loops = [];
    loopRoots.forEach((root) => {
      const video = root.querySelector("video");
      const toggle = root.querySelector("[data-loop-video-toggle]");
      if (!video || !toggle || typeof video.play !== "function") return;
      loops.push({ root, video, toggle, userPaused: false, inView: false });
    });
    // 767px 以下は data-src-sp（あれば）、それ以外は data-src-pc か data-src
    const sourceFor = (loop) => {
      const video = loop.video;
      return (narrow.matches && video.getAttribute("data-src-sp")) || video.getAttribute("data-src-pc") || video.getAttribute("data-src");
    };
    const setPausedLabel = (loop, paused) => {
      loop.toggle.classList.toggle("is-paused", paused);
      loop.toggle.setAttribute("aria-label", paused ? "動画を再生する" : "動画を一時停止する");
    };
    const load = (loop) => {
      if (reduceMotion.matches) return;
      if (loop.video.getAttribute("src")) return;
      const src = sourceFor(loop);
      if (!src) return;
      loop.video.muted = true;
      loop.video.preload = "auto";
      // data-start="0.5"：1周目だけ、その秒から始める（動画の頭の白いフェードを飛ばし、静止画から白へ切り替わって見えないように）
      const startAt = Number(loop.video.getAttribute("data-start")) || 0;
      if (startAt > 0) {
        loop.video.addEventListener(
          "loadedmetadata",
          () => {
            try {
              loop.video.currentTime = startAt;
            } catch (error) {
              // 位置を変えられない環境では頭から再生する
            }
          },
          { once: true }
        );
      }
      loop.video.src = src;
    };
    const tryPlay = (loop) => {
      if (loop.userPaused || !loop.inView || reduceMotion.matches || !loop.video.getAttribute("src")) return;
      const result = loop.video.play();
      if (result && typeof result.catch === "function") result.catch(() => {});
    };
    const showPoster = (loop) => {
      loop.video.pause();
      loop.root.classList.remove("is-playing");
      loop.toggle.hidden = true;
    };
    loops.forEach((loop) => {
      loop.video.addEventListener("playing", () => {
        loop.root.classList.add("is-playing");
        loop.toggle.hidden = false;
        setPausedLabel(loop, false);
      });
      loop.video.addEventListener("pause", () => setPausedLabel(loop, true));
      loop.toggle.addEventListener("click", () => {
        if (loop.video.paused) {
          loop.userPaused = false;
          tryPlay(loop);
        } else {
          loop.userPaused = true;
          loop.video.pause();
        }
      });
    });
    const loopOf = (video) => loops.find((loop) => loop.video === video);
    const start = () => {
      // 少し手前（上下 200px）に来たら読み込みを始める
      const near = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) load(loopOf(entry.target));
          });
        },
        { rootMargin: "200px 0px" }
      );
      // 25% 以上見えている間だけ再生する（isIntersecting は少しでも重なれば true なので割合で見る）
      const view = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const loop = loopOf(entry.target);
            loop.inView = entry.isIntersecting && entry.intersectionRatio >= 0.25;
            if (loop.inView) {
              load(loop);
              tryPlay(loop);
            } else {
              loop.video.pause();
            }
          });
        },
        { threshold: [0, 0.25, 0.5] }
      );
      loops.forEach((loop) => {
        near.observe(loop.video);
        view.observe(loop.video);
      });
    };
    // 途中で「動きを減らす」にしたら止めて静止画に戻す
    onChange(reduceMotion, () => {
      loops.forEach((loop) => {
        if (reduceMotion.matches) {
          showPoster(loop);
        } else if (loop.inView) {
          load(loop);
          tryPlay(loop);
        }
      });
    });
    // 幅が変わってスマホ版と PC 版が入れ替わったら、動画も差し替える
    // （ボタンで止めていたときは、また押して再生できるようにボタンを残す）
    onChange(narrow, () => {
      loops.forEach((loop) => {
        const current = loop.video.getAttribute("src");
        const next = sourceFor(loop);
        if (!current || !next || current === next) return;
        loop.root.classList.remove("is-playing");
        if (!loop.userPaused) loop.toggle.hidden = true;
        loop.video.src = next;
        tryPlay(loop);
      });
    });
    // 最初の表示（静止画・文字）を先に済ませてから、動画を取りに行く
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
  }

  // 説明動画は、押してからダイアログで再生する。押すまで動画を読み込まない（preload="none"・src は押したときに入れる）
  // スマホの縦持ちは縦型（1080×1920）、それ以外は横長（1920×1080）
  const movieDialog = document.querySelector("[data-movie-dialog]");
  const movieVideo = movieDialog && movieDialog.querySelector("video");
  if (movieDialog && movieVideo) {
    const portrait = window.matchMedia("(max-width: 767px) and (orientation: portrait)");
    const closeMovie = () => {
      movieVideo.pause();
      if (typeof movieDialog.close === "function" && movieDialog.open) movieDialog.close();
      else movieDialog.removeAttribute("open");
    };
    document.querySelectorAll("[data-movie-open]").forEach((button) => {
      button.addEventListener("click", () => {
        const sp = portrait.matches;
        const src = movieVideo.getAttribute(sp ? "data-src-sp" : "data-src-pc");
        movieDialog.classList.toggle("is-portrait", sp);
        if (movieVideo.getAttribute("src") !== src) {
          movieVideo.poster = movieVideo.getAttribute(sp ? "data-poster-sp" : "data-poster-pc") || "";
          movieVideo.src = src;
        }
        // 音声トラックの無い動画は消音にしておくと、どのブラウザでも押した直後に再生が始まる。
        // 音ありの動画にするときは、<video> に data-has-audio を付ける（押してからなので音ありでも再生できる）
        movieVideo.muted = !movieVideo.hasAttribute("data-has-audio");
        if (typeof movieDialog.showModal === "function") movieDialog.showModal();
        else movieDialog.setAttribute("open", ""); // <dialog> の無い古いブラウザでは、その場に出す
        const result = movieVideo.play();
        if (result && typeof result.catch === "function") result.catch(() => {});
      });
    });
    movieDialog.querySelectorAll("[data-movie-close]").forEach((button) => button.addEventListener("click", closeMovie));
    // 動画の外（暗い背景）を押したら閉じる。Esc で閉じたときも止める
    movieDialog.addEventListener("click", (event) => {
      if (event.target === movieDialog) closeMovie();
    });
    movieDialog.addEventListener("close", () => movieVideo.pause());
  }
  // 0円で使える目安の計算（#capacity）。前提は HTML の注記と同じ：写真1枚 約0.6MB・1年365日・5GB＝5,120MB。
  // 数字はアプリの src/lib/plans.ts（フリーは会社で5GB、プロは1人10GB×人数）と合わせる。
  // JS が無いときは計算の欄を出さない（hidden のまま。例のカードと注記だけで伝わる）
  const capacityCalc = document.querySelector("[data-capacity-calc]");
  if (capacityCalc) {
    const FREE_MB = 5 * 1024;
    const PHOTO_MB = 0.6;
    const DAYS_PER_YEAR = 365;
    const PRO_GB_PER_SEAT = 10;
    const people = capacityCalc.querySelector("[data-calc-people]");
    const peopleOut = capacityCalc.querySelector("[data-calc-people-out]");
    const photoChoices = capacityCalc.querySelectorAll("[data-calc-photos]");
    const years = capacityCalc.querySelector("[data-calc-years]");
    const bar = capacityCalc.querySelector("[data-calc-bar]");
    const usage = capacityCalc.querySelector("[data-calc-usage]");
    const pro = capacityCalc.querySelector("[data-calc-pro]");
    // 1GB 未満は10MB単位、10GB 未満は小数1桁
    const size = (mb) => {
      if (mb < 1024) return `約${Math.max(10, Math.round(mb / 10) * 10)}MB`;
      const gb = mb / 1024;
      return `約${gb < 10 ? Math.round(gb * 10) / 10 : Math.round(gb)}GB`;
    };
    // 「約3年4か月」。端数の月は切り捨てて、長めに言わない
    const duration = (yearCount) => {
      if (yearCount >= 10) return "10年以上";
      const months = Math.floor(yearCount * 12 + 1e-9);
      if (months < 1) return "1か月未満";
      const y = Math.floor(months / 12);
      const m = months % 12;
      return `約${y ? `${y}年` : ""}${m ? `${m}か月` : ""}`;
    };
    const update = () => {
      const count = Math.min(50, Math.max(1, Math.round(Number(people && people.value) || 7)));
      let perDay = 1;
      photoChoices.forEach((choice) => {
        if (choice.checked) perDay = Number(choice.value) || 1;
      });
      const perYear = count * perDay * PHOTO_MB * DAYS_PER_YEAR;
      const share = Math.min(100, (perYear / FREE_MB) * 100);
      if (peopleOut) peopleOut.textContent = `${count}人`;
      if (people) people.setAttribute("aria-valuetext", `${count}人`);
      if (years) years.textContent = duration(FREE_MB / perYear);
      if (bar) bar.style.width = `${share}%`;
      if (usage) {
        usage.textContent = perYear >= FREE_MB
          ? `1年で${size(perYear)}（1年たたずに5GBに届きます）`
          : `1年で${size(perYear)}（5GBの${Math.round(share)}%）`;
      }
      if (pro) {
        pro.textContent = `足りなくなったら、プロプラン（1人${PRO_GB_PER_SEAT}GB×人数。${count}人なら${count * PRO_GB_PER_SEAT}GB）か、容量の追加（100GBごと）にできます。`;
      }
    };
    if (people) people.addEventListener("input", update);
    photoChoices.forEach((choice) => choice.addEventListener("change", update));
    capacityCalc.hidden = false;
    update();
  }

  // ---------- 計測（報告革命） ----------
  // - Vercel Web Analytics（va）：utm_source 付きの流入を送り、同じタブの間はクリックにも流入元を付ける
  // - GA4（gtag）：head で定義。本番のドメイン以外では送らない。パラメータ名は GA4 のカスタム定義
  //   （cta_position / faq_question / section_id / feature_tab）と合わせる
  // - Metaピクセル（fbq）：meta-pixel.js が本番のドメインだけで読み込む。
  //   「無料ではじめる」は Lead、LINE での相談は Contact
  const track = (name, data) => {
    if (typeof window.va === "function") window.va("event", { name, data });
  };
  const trackMeta = (name, data) => {
    if (typeof window.fbq === "function") window.fbq("track", name, data);
  };
  const gaEvent = (name, params) => {
    if (typeof window.gtag === "function") window.gtag("event", name, params);
  };
  const clip = (value) => String(value).slice(0, 100);
  const textOf = (element) => clip(String((element && element.textContent) || "").replace(/\s+/g, " ").trim());
  // プライベートブラウズなどで sessionStorage が使えなくても、計測以外は動かす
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

  // 主な行動「無料ではじめる」（アプリの /signup）。押した場所は data-cta="hero" のように書く
  document.querySelectorAll("[data-cta]").forEach((link) => {
    link.addEventListener("click", () => {
      const position = link.getAttribute("data-cta");
      track("Signup Click", { position, source: source || "(none)" });
      // GA4 ではキーイベント（成果）として数える
      gaEvent("signup_click", { cta_position: position });
      trackMeta("Lead", { content_name: "無料ではじめる", content_category: position });
    });
  });

  // 2つ目の窓口「LINEで相談する」
  document.querySelectorAll("[data-line-cta]").forEach((link) => {
    link.addEventListener("click", () => {
      const position = link.getAttribute("data-line-cta");
      track("LINE Click", { position, source: source || "(none)" });
      gaEvent("line_click", { cta_position: position });
      trackMeta("Contact", { content_name: "LINE相談", content_category: position });
    });
  });

  // アプリのストア・紹介動画（YouTube）へのリンク
  document.querySelectorAll("[data-app-link]").forEach((link) => {
    link.addEventListener("click", () => gaEvent("app_store_click", { store: link.getAttribute("data-app-link") }));
  });
  document.querySelectorAll("[data-video-link]").forEach((link) => {
    link.addEventListener("click", () => gaEvent("video_link_click", { video_id: link.getAttribute("data-video-link") }));
  });

  // 機能のタブを押して切り替えたら、どのタブかを送る（最初の表示・URL の #feature-… では送らない）
  document.querySelectorAll('[data-tabs] [role="tab"]').forEach((tab) => {
    // タブの文字は番号つき（「01掲示板」）なので、パネルの id（feature-task → task）で送る
    tab.addEventListener("click", () =>
      gaEvent("feature_tab_select", { feature_tab: clip((tab.getAttribute("aria-controls") || "").replace(/^feature-/, "")) })
    );
  });

  // 説明動画（ダイアログ）。再生と最後まで見たことを送る。動画の名前（data-video-id、例 3min）に縦型（tall）か横長（wide）かを付ける
  if (movieVideo) {
    const movieId = clip(movieDialog.getAttribute("data-video-id") || "intro");
    const kindOf = () => (movieDialog.classList.contains("is-portrait") ? "tall" : "wide");
    let playedSrc = "";
    movieVideo.addEventListener("play", () => {
      const src = movieVideo.getAttribute("src") || "";
      if (playedSrc === src) return;
      playedSrc = src;
      gaEvent("video_play", { video_id: `${movieId}_${kindOf()}`, video_start: 0 });
      track("Movie Play", { kind: kindOf(), source: source || "(none)" });
    });
    movieVideo.addEventListener("ended", () => gaEvent("video_complete", { video_id: `${movieId}_${kindOf()}` }));
  }

  // よくある質問を開いたら、どの質問かを送る（閉じたときは送らない）
  document.querySelectorAll(".faq-list details").forEach((item) => {
    item.addEventListener("toggle", () => {
      if (!item.open) return;
      gaEvent("faq_open", { faq_question: textOf(item.querySelector("summary")) });
    });
  });

  // どの区切りまで読まれたか。id のある区切りが1秒以上画面に入っていたら、区切りごとに1回だけ送る
  // （ページ内リンクのなめらかなスクロールで通り過ぎただけの区切りは数えない）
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
})();
