(() => {
  "use strict";

  const video = document.getElementById("player");
  const chapters = Array.from(document.querySelectorAll(".chapters a"), (link) => ({
    link,
    start: Number(new URL(link.href).searchParams.get("t")),
  }));

  // 検索結果や共有リンクから入ったときも、再生ボタンを押すまでは音を出さない。
  const start = Number(new URLSearchParams(location.search).get("t"));
  if (start > 0 && chapters.some((chapter) => chapter.start === start)) video.currentTime = start;

  for (const { link, start } of chapters) {
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      video.currentTime = start;
      video.play().catch(() => video.focus());
      video.scrollIntoView({ block: "nearest" });
      const url = new URL(location.href);
      url.searchParams.set("t", start);
      history.replaceState(null, "", url);
    });
  }

  let current;
  video.addEventListener("timeupdate", () => {
    const chapter = chapters.findLast(({ start }) => video.currentTime >= start);
    if (current === chapter) return;
    current?.link.removeAttribute("aria-current");
    chapter?.link.setAttribute("aria-current", "true");
    current = chapter;
  });

  // トップの動画と同じイベント名で、どの章から見始めたかも記録する。
  const videoId = "3minvoice_wide";
  video.addEventListener("playing", () => {
    window.gtag("event", "video_play", { video_id: videoId, video_start: Math.floor(video.currentTime) });
  }, { once: true });
  video.addEventListener("ended", () => window.gtag("event", "video_complete", { video_id: videoId }));
})();
