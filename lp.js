(() => {
  "use strict";

  const supportsObserver = typeof window.IntersectionObserver === "function";

  // 動き（モーション）の共通の道具。見た目は lp.css の「モーション」、考え方は docs/lp-plan.md の 7章。
  // tests の vm には matchMedia・requestAnimationFrame・document.createElement が無いことがあるので、あるときだけ使う
  const media = (query) => (typeof window.matchMedia === "function" ? window.matchMedia(query) : { matches: false });
  const motionQuery = media("(prefers-reduced-motion: reduce)");
  const motionOk = () => !motionQuery.matches;
  const raf = (callback) =>
    typeof window.requestAnimationFrame === "function" ? window.requestAnimationFrame(callback) : callback();
  const canCreate = typeof document.createElement === "function";
  // animate() の終わり。animate() はあっても .finished が無い古いブラウザでは、時間で片づける
  const whenFinished = (animation, done, cancelled, ms) => {
    if (animation && animation.finished && typeof animation.finished.then === "function") animation.finished.then(done, cancelled);
    else window.setTimeout(done, ms);
  };

  // 表示アニメーション。IntersectionObserver が使えない環境では最初から表示する。
  // （スクロールに合わせた動き（animation-timeline）が使えるブラウザは CSS だけで出す。この印は使えないブラウザのため）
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
  // 動き：選んだタブの下をガラスの粒がすべり、パネルは前のタブより右なら右から・左なら左から入る（動きを減らす設定では切り替わるだけ）
  document.querySelectorAll("[data-tabs]").forEach((root) => {
    const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
    const list = root.querySelector('[role="tablist"]');
    const panelOf = (tab) => document.getElementById(tab.getAttribute("aria-controls"));
    let glider = null;
    if (list && tabs.length && canCreate) {
      glider = document.createElement("span");
      glider.className = "tab-glider";
      glider.setAttribute("aria-hidden", "true");
      list.insertBefore(glider, list.firstChild);
      list.classList.add("has-glider");
    }
    let current = null;
    const placeGlider = () => {
      if (!glider || !current) return;
      list.style.setProperty("--x", `${current.offsetLeft}px`);
      list.style.setProperty("--y", `${current.offsetTop}px`);
      list.style.setProperty("--w", `${current.offsetWidth}px`);
      list.style.setProperty("--h", `${current.offsetHeight}px`);
    };
    // スマホでタブが横にはみ出しているときは、選んだタブを並びの真ん中へ（ページは縦に動かさない）
    const centerTab = (tab) => {
      if (!list || typeof list.scrollTo !== "function" || list.scrollWidth <= list.clientWidth) return;
      list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: motionOk() ? "smooth" : "auto" });
    };
    const enter = (panel, back) => {
      if (!panel || !motionOk()) return;
      panel.classList.remove("is-entering", "is-back");
      void panel.offsetWidth; // 同じパネルでもう一度動かすため
      panel.classList.add("is-entering");
      panel.classList.toggle("is-back", back);
    };
    const select = (tab, focus, byUser) => {
      const previous = current;
      tabs.forEach((item) => {
        const selected = item === tab;
        item.setAttribute("aria-selected", String(selected));
        item.tabIndex = selected ? 0 : -1;
        const panel = panelOf(item);
        if (panel) panel.hidden = !selected;
      });
      current = tab;
      if (focus) tab.focus();
      placeGlider();
      if (byUser && previous && previous !== tab) {
        enter(panelOf(tab), tabs.indexOf(tab) < tabs.indexOf(previous));
        centerTab(tab);
      }
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => select(tab, false, true));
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
        select(next, true, true);
      });
      // 触れた時点でそのパネルの静止画を読み始める（切り替えた瞬間に白く空かないように）
      const warm = () => {
        const panel = panelOf(tab);
        if (panel) panel.querySelectorAll('img[loading="lazy"]').forEach((img) => img.setAttribute("loading", "eager"));
      };
      tab.addEventListener("pointerenter", warm, { once: true });
      tab.addEventListener("focus", warm, { once: true });
    });
    // タブへのページ内リンク（ファーストビューの機能の札・各パネルの「次は◯◯を見る」）は、そのタブを開いてタブの並びを見せる
    // （隠れているパネルへは、ブラウザがスクロールできない）。JS が無いときは、縦に並んだパネルへ普通に移る
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      const tab = tabs.find((item) => `#${item.getAttribute("aria-controls")}` === link.getAttribute("href"));
      if (!tab) return;
      link.addEventListener("click", (event) => {
        // Cmd・Ctrl・Shift・Alt を押しながら・中ボタンは、ブラウザに任せる（新しいタブ・ウィンドウで開く）
        if (event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        // tab.click() にしない（GA4 の feature_tab_select はタブを押したときだけ数える）
        select(tab, false, true);
        if (typeof root.scrollIntoView === "function") root.scrollIntoView({ block: "start", behavior: motionOk() ? "smooth" : "auto" });
        tab.focus({ preventScroll: true });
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
    if (glider) {
      // 最初の位置に置いてから、すべる動きを付ける（読み込んだ瞬間に左端からすべって来ないように）
      raf(() => raf(() => list.classList.add("is-ready")));
      window.addEventListener("resize", () => raf(placeGlider), { passive: true });
    }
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
    // 動き：答え（使える期間）が変わったら、数字が少し弾む
    if (years && motionOk()) {
      let shown = years.textContent;
      const bump = () => {
        if (years.textContent === shown) return;
        shown = years.textContent;
        years.classList.remove("is-bump");
        void years.offsetWidth; // 続けて変えたときも、もう一度弾ませる
        years.classList.add("is-bump");
      };
      if (people) people.addEventListener("input", bump);
      photoChoices.forEach((choice) => choice.addEventListener("change", bump));
    }
    // スライダーの下（1人と50人の間）に「動かしてみて」の案内。触ったら消える（飾りなので、読み上げない段落の中に置く）
    const rangeScale = capacityCalc.querySelector(".capacity-range-scale");
    if (rangeScale && people && canCreate) {
      const hint = document.createElement("span");
      hint.className = "capacity-hint";
      hint.textContent = "← 動かしてみて →";
      rangeScale.insertBefore(hint, rangeScale.lastElementChild);
      const done = () => hint.classList.add("is-done");
      ["input", "pointerdown", "keydown"].forEach((type) => people.addEventListener(type, done, { once: true }));
    }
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

  // ---------- モーション（docs/lp-plan.md の 7章。見た目は lp.css の「モーション」） ----------
  // どれも、要素が無い・IntersectionObserver が無い・動きを減らす設定 のときは何もしないか、動かない形のまま出す

  // 最初から画面に入っているもの（ファーストビュー）は、隠さない・動かさない
  const inFirstView = (element) =>
    typeof element.getBoundingClientRect === "function" && element.getBoundingClientRect().top < (window.innerHeight || 0);

  // 見えたら1回だけ印（is-play）を付ける（押印・跳ねる・飛ぶなど、時間で動くもの）。
  // 動く前に隠すのは、ここで印（is-armed）を付けたものだけ（lp.css）。lp.js が読めないときは、どれも最初から見えている
  const playOnce = (elements, onPlay, options) => {
    if (!elements.length) return;
    if (!supportsObserver || !motionOk()) {
      elements.forEach((element) => element.classList.add("is-play"));
      return;
    }
    // 見え始めの1回目の知らせは、決めた割合（threshold）に届いていなくても isIntersecting になるので、割合も見る
    const need = options && typeof options.threshold === "number" ? options.threshold * 0.98 : 0;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting || entry.intersectionRatio < need) return;
        observer.unobserve(entry.target);
        entry.target.classList.add("is-play");
        if (onPlay) onPlay(entry.target);
      });
    }, options || { rootMargin: "0px 0px -15% 0px", threshold: 0 });
    elements.forEach((element) => {
      if (inFirstView(element)) return;
      element.classList.add("is-armed");
      observer.observe(element);
    });
  };

  // 押印する数字（数字の帯・0円の目安・料金）と、強みの「×」の札（data-play）
  playOnce(Array.from(document.querySelectorAll("[data-play]")));
  // 容量の計算機の「← 動かしてみて →」：見えたときに揺らす（読み込んだときに画面の外で終わらないように）
  playOnce(Array.from(document.querySelectorAll(".capacity-hint")));

  // 中間 CTA のカノエくん：見えたら下から跳ねて出てきて、動くスタンプ（同じ 228×270。枠は動かない）に替わる。
  // 通信を減らす設定・動きを減らす設定のときは静止画のまま
  const chara = document.querySelector("[data-animated-src]");
  if (chara) {
    const connection = window.navigator && window.navigator.connection;
    const saveData = Boolean(connection && connection.saveData);
    playOnce(
      [chara],
      () => {
        const src = chara.getAttribute("data-animated-src");
        if (!src || saveData || !motionOk() || typeof window.Image !== "function") return;
        const preload = new window.Image();
        preload.onload = () => chara.setAttribute("src", src);
        preload.src = src;
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0 }
    );
  }

  // グループLINEと報告革命を押して見比べる（#compare の [data-line-vs]）。2つのパネルは同じ場所に重ね、
  // 見ていない方は inert（Tab で移らない・読み上げない）。押した方を aria-pressed で示す
  document.querySelectorAll("[data-line-vs]").forEach((root) => {
    const buttons = Array.from(root.querySelectorAll("[data-mode]"));
    const panels = Array.from(root.querySelectorAll("[data-panel]"));
    if (buttons.length < 2 || panels.length < 2) return;
    const chat = root.querySelector(".line-chat");
    const STEP_MS = 700;
    let mode = "";
    let touched = false;
    let flowing = [];
    // LINE のトーク：最初はお知らせだけが一番下に見え、雑談が1つ届くたびに上へ押し出されて見えなくなる（WAAPI）。
    // 位置は offsetTop で測る（動かしている最中の見た目の位置に左右されない）
    const buildFlow = () => {
      flowing.forEach((animation) => animation.cancel());
      flowing = [];
      if (!chat || !motionOk() || !supportsObserver) return false;
      const items = Array.from(chat.children);
      if (items.length < 2 || typeof items[0].animate !== "function") return false;
      chat.classList.add("is-flowing");
      const height = chat.clientHeight;
      const shifts = items.map((item) => Math.max(0, height - (item.offsetTop + item.offsetHeight)));
      const steps = items.length - 1;
      const at = (k) => k / (steps + 1);
      const ease = "cubic-bezier(0.3, 0.9, 0.3, 1)";
      const moves = [{ transform: `translateY(${shifts[0]}px)`, offset: 0 }];
      for (let k = 1; k <= steps; k += 1) {
        moves.push({ transform: `translateY(${shifts[k - 1]}px)`, offset: at(k) - 0.06, easing: ease });
        moves.push({ transform: `translateY(${shifts[k]}px)`, offset: at(k) });
      }
      moves.push({ transform: `translateY(${shifts[steps]}px)`, offset: 1 });
      const timing = { duration: STEP_MS * (steps + 1), fill: "both" };
      items.forEach((item, i) => {
        flowing.push(item.animate(moves, timing));
        if (i === 0) return;
        const fade = [{ opacity: 0, offset: 0 }, { opacity: 0, offset: at(i) - 0.06 }, { opacity: 1, offset: at(i) }, { opacity: 1, offset: 1 }];
        flowing.push(item.animate(fade, timing));
      });
      flowing.forEach((animation) => animation.pause());
      return true;
    };
    const playFlow = () => {
      if (buildFlow()) flowing.forEach((animation) => animation.play());
    };
    const show = (next, byUser) => {
      const changed = next !== mode;
      mode = next;
      buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.getAttribute("data-mode") === next)));
      panels.forEach((panel) => {
        const active = panel.getAttribute("data-panel") === next;
        panel.classList.toggle("is-active", active);
        if (active) panel.removeAttribute("inert");
        else panel.setAttribute("inert", "");
      });
      if (!byUser) return;
      touched = true;
      root.classList.remove("is-hint");
      if (changed) gaEvent("compare_demo", { compare_mode: next });
      if (next === "line") playFlow();
    };
    buttons.forEach((button) => button.addEventListener("click", () => show(button.getAttribute("data-mode"), true)));
    root.classList.add("is-ready");
    show("line", false);
    // 見える前から最初の形（お知らせだけ）にしておき、トークが見えたら流す。
    // 流し終わっても押していなければ、「報告革命だと」のボタンの縁を3回光らせる
    if (chat && !inFirstView(chat) && buildFlow()) {
      playOnce(
        [chat],
        () => {
          if (touched) return;
          playFlow();
          window.setTimeout(() => {
            if (!touched) root.classList.add("is-hint");
          }, STEP_MS * chat.children.length + 600);
        },
        { threshold: 0.6 }
      );
    }
  });

  // 仕組み（#workflow）：真ん中の「報告革命」が画面の真ん中に来たら、LINE の吹き出しの影が報告革命に吸い込まれ、
  // 4つの場所へ飛んでいく。影は読み上げない別の並び（aria-hidden）に作り、飛び終わったら消す
  const flowBox = document.querySelector(".workflow .flow");
  const flowCore = flowBox && flowBox.querySelector(".flow-core");
  if (flowBox && flowCore && supportsObserver && canCreate && typeof flowBox.animate === "function") {
    const cols = flowBox.querySelectorAll(".flow-col");
    const from = cols.length > 1 ? Array.from(cols[0].children) : [];
    const to = cols.length > 1 ? Array.from(cols[1].children) : [];
    let layer = null;
    const center = (rect) => [rect.left + rect.width / 2, rect.top + rect.height / 2];
    const place = (ghost, rect, base) => {
      ghost.style.left = `${rect.left - base.left}px`;
      ghost.style.top = `${rect.top - base.top}px`;
      ghost.style.width = `${rect.width}px`;
      layer.appendChild(ghost);
    };
    const fly = () => {
      if (!motionOk() || !from.length || from.length !== to.length) return;
      if (!layer) {
        layer = document.createElement("ul");
        layer.className = "flow-col flow-ghosts";
        layer.setAttribute("aria-hidden", "true");
        flowBox.appendChild(layer);
      }
      layer.textContent = "";
      const base = flowBox.getBoundingClientRect();
      const [cx, cy] = center(flowCore.getBoundingClientRect());
      // 吹き出しが1つ入るたびに、真ん中が少しふくらむ
      flowCore.animate([{ transform: "scale(1)" }, { transform: "scale(1.05)" }, { transform: "scale(1)" }], {
        duration: 280,
        delay: 480,
        iterations: from.length,
        easing: "ease-in-out",
      });
      from.forEach((item, i) => {
        const a = item.getBoundingClientRect();
        const b = to[i].getBoundingClientRect();
        const [ax, ay] = center(a);
        const [bx, by] = center(b);
        const delay = i * 280;
        // 1本目：吹き出しの影が真ん中へ吸い込まれる
        const ghost = item.cloneNode(true);
        ghost.classList.add("is-from");
        place(ghost, a, base);
        const ghostMove = ghost.animate(
          [
            { transform: "translate(0, 0) scale(1)", opacity: 0.95 },
            { transform: `translate(${cx - ax}px, ${cy - ay}px) scale(0.3)`, opacity: 0.2 },
          ],
          { duration: 620, delay, easing: "cubic-bezier(0.55, 0, 0.35, 1)", fill: "both" }
        );
        whenFinished(
          ghostMove,
          () => ghost.remove(),
          () => ghost.remove(),
          delay + 620
        );
        // 2本目：行き先の形になって、真ん中から4つの場所へ出ていく
        const out = to[i].cloneNode(true);
        place(out, b, base);
        const outMove = out.animate(
          [
            { transform: `translate(${cx - bx}px, ${cy - by}px) scale(0.3)`, opacity: 0 },
            { transform: `translate(${(cx - bx) * 0.5}px, ${(cy - by) * 0.5}px) scale(0.7)`, opacity: 1, offset: 0.4 },
            { transform: "translate(0, 0) scale(1)", opacity: 1 },
          ],
          { duration: 640, delay: delay + 560, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" }
        );
        whenFinished(
          outMove,
          () => {
            out.remove();
            to[i].classList.add("is-arrived");
            window.setTimeout(() => to[i].classList.remove("is-arrived"), 1600);
          },
          () => out.remove(),
          delay + 1200
        );
      });
    };
    // スマホは縦に並ぶので、真ん中の報告革命の中心が画面の真ん中まで上がってきたとき（画面の上半分に半分入ったとき）に飛ばす。
    // そのとき吹き出しは上・行き先は下に見えている（375×812 で確かめた）
    playOnce([flowCore], fly, { rootMargin: "0px 0px -50% 0px", threshold: 0.5 });
    const caption = flowBox.parentElement && flowBox.parentElement.querySelector(".flow-caption");
    if (caption && motionOk()) {
      const replay = document.createElement("button");
      replay.type = "button";
      replay.className = "flow-replay";
      const icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = "↻ ";
      replay.append(icon, "もう一度、仕分けを見る");
      replay.addEventListener("click", fly);
      caption.insertAdjacentElement("afterend", replay);
    }
  }

  // PC のマウス：ファーストビューと機能の画面が、マウスに合わせて少し傾く。
  // 締めの CTA の周りの画面は、マウスと反対へ少しずれる（奥行きの量は lp.css）
  const finePointer = media("(hover: hover) and (pointer: fine)");
  const followPointer = (area, apply) => {
    let frame = 0;
    let inside = false;
    let last = null;
    area.addEventListener("pointermove", (event) => {
      inside = true;
      last = event;
      if (frame) return;
      frame = 1;
      raf(() => {
        frame = 0;
        if (!inside || !last) return;
        const rect = area.getBoundingClientRect();
        apply((last.clientX - rect.left) / rect.width - 0.5, (last.clientY - rect.top) / rect.height - 0.5);
      });
    });
    area.addEventListener("pointerleave", () => {
      inside = false;
      apply(null, null);
    });
  };
  if (finePointer.matches && motionOk()) {
    document.querySelectorAll(".hero-visual, .feature-visual").forEach((box) => {
      box.classList.add("is-tilt");
      followPointer(box, (x, y) => {
        box.classList.toggle("is-tilting", x !== null);
        box.style.setProperty("--rx", `${x === null ? 0 : (-y * 7).toFixed(2)}deg`);
        box.style.setProperty("--ry", `${x === null ? 0 : (x * 9).toFixed(2)}deg`);
      });
    });
    const finalSection = document.querySelector(".final-cta");
    const scatter = finalSection && finalSection.querySelector(".final-scatter");
    if (scatter) {
      followPointer(finalSection, (x, y) => {
        scatter.style.setProperty("--px", x === null ? "0" : (x * 2).toFixed(3));
        scatter.style.setProperty("--py", y === null ? "0" : (y * 2).toFixed(3));
      });
    }
  }

  // 目次（PC の右端。1280px 以上で lp.css が出す）：いま読んでいる章に印を付け、ファーストビューを過ぎたら出す
  const CHAPTERS = [
    ["capacity", "0円の目安", ["capacity"]],
    ["screens", "画面", ["screens"]],
    ["problem", "LINEとの違い", ["problem", "compare"]],
    ["workflow", "仕組み", ["movie", "workflow"]],
    ["features", "機能", ["features", "cta-band", "strengths", "benefits"]],
    ["price", "料金", ["price"]],
    ["cases", "活用例", ["cases", "company"]],
    ["faq", "質問・はじめ方", ["faq", "steps", "final-cta"]],
  ];
  const hero = document.querySelector(".hero");
  if (hero && supportsObserver && canCreate && document.body) {
    const nav = document.createElement("nav");
    nav.className = "chapter-nav";
    nav.setAttribute("aria-label", "このページの目次");
    const ol = document.createElement("ol");
    const links = CHAPTERS.map(([id, label]) => {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#${id}`;
      const dot = document.createElement("span");
      dot.className = "chapter-dot";
      dot.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.className = "chapter-label";
      text.textContent = label;
      link.append(dot, text);
      li.appendChild(link);
      ol.appendChild(li);
      return link;
    });
    nav.appendChild(ol);
    document.body.appendChild(nav);
    const chapterOf = new Map();
    CHAPTERS.forEach(([, , names], index) => names.forEach((name) => chapterOf.set(name, index)));
    let currentChapter = -1;
    const setCurrent = (index) => {
      if (index === currentChapter) return;
      currentChapter = index;
      links.forEach((link, i) => {
        if (i !== index) {
          link.removeAttribute("aria-current");
          return;
        }
        link.setAttribute("aria-current", "location");
        // 章が変わったら、その名前を少しだけ見せる
        const label = link.querySelector(".chapter-label");
        if (!label || !motionOk() || !nav.classList.contains("is-visible")) return;
        label.classList.add("is-flash");
        window.setTimeout(() => label.classList.remove("is-flash"), 1400);
      });
    };
    // 画面の真ん中の線にかかっている区切りを「いま」とする
    const chapterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const index = chapterOf.get(entry.target.getAttribute("data-section"));
          setCurrent(index === undefined ? -1 : index);
        });
      },
      { rootMargin: "-49% 0px -50% 0px", threshold: 0 }
    );
    document.querySelectorAll("main > section[data-section]").forEach((section) => chapterObserver.observe(section));
    new IntersectionObserver((entries) => {
      entries.forEach((entry) => nav.classList.toggle("is-visible", !entry.isIntersecting));
    }).observe(hero);
  }

  // 作っている会社の「47人」（data-count）：下から入ってきたときだけ数え上げる。
  // 最初の表示・クローラー・上から戻ってきたときは元の数字のまま。桁は変えない（横にずれない）
  const counters = Array.from(document.querySelectorAll("[data-count]"));
  if (counters.length && supportsObserver && motionOk() && typeof window.requestAnimationFrame === "function") {
    const countObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          countObserver.unobserve(entry.target);
          if (entry.boundingClientRect.top < (window.innerHeight || 0) * 0.5) return;
          const node = entry.target.firstChild;
          if (!node || node.nodeType !== 3) return;
          const final = node.nodeValue;
          const target = Number(final.trim());
          if (!Number.isInteger(target) || target < 10) return;
          const floor = 10 ** (String(target).length - 1);
          let start = 0;
          const step = (now) => {
            if (!start) start = now;
            const t = Math.min(1, (now - start) / 900);
            node.nodeValue = t < 1 ? String(Math.round(floor + (target - floor) * (1 - (1 - t) ** 3))) : final;
            if (t < 1) window.requestAnimationFrame(step);
          };
          window.requestAnimationFrame(step);
        });
      },
      { threshold: 0.6 }
    );
    counters.forEach((element) => countObserver.observe(element));
  }

  // 「次はこれ」を押したら、どこへ進んだかを送る（行き先の区切りの id。説明動画は movie）
  document.querySelectorAll(".next-teaser").forEach((teaser) => {
    teaser.addEventListener("click", () =>
      gaEvent("next_teaser_click", { section_id: clip((teaser.getAttribute("href") || "#movie").replace(/^#/, "")) })
    );
  });
})();
