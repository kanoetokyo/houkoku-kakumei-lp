"use strict";

// Notion のブロックを記事本文の HTML にする。
const { IMAGE_WIDTHS, imageProxyUrl } = require("./notion");

const SITE_ORIGIN = "https://hokokukakumei.com";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isNotionUrl(href) {
  return /^https?:\/\/([\w-]+\.)?(notion\.so|notion\.site|notion\.com)\//.test(href);
}

// 本文に書いた「無料ではじめる」（アプリの申し込み）と公式LINEのリンク。script.js が [data-cta]・[data-line-cta] を数えるので、
// 記事末の案内（data-cta="blog"）と分けて data-cta="blog-body"・data-line-cta="blog-body" を付ける
const SIGNUP_URL_PATTERN = /^https:\/\/app\.hokokukakumei\.com\/signup(?:[/?#]|$)/;
const LINE_URL_PATTERN = /^https:\/\/lin\.ee\//;
const BODY_POSITION = "blog-body";
// 記事で配るひな形（assets/downloads/）。リンクだけの段落はボタンの形にし、日本語の名前で保存させる。
// 押した数は script.js が [data-download] を数える。ファイルを足したら、保存するときの名前をここに書く
const DOWNLOADS = {
  "/assets/downloads/hikitsugisho-template-20261231.xlsx": "引き継ぎ書テンプレート.xlsx",
};

function linkHtml(href, inner) {
  if (href.startsWith("/") || href.startsWith(`${SITE_ORIGIN}/`) || href === SITE_ORIGIN) {
    const path = href.startsWith(SITE_ORIGIN) ? href.slice(SITE_ORIGIN.length) || "/" : href;
    if (Object.hasOwn(DOWNLOADS, path)) {
      return `<a class="post-download" href="${path}" download="${escapeHtml(DOWNLOADS[path])}" data-download="${path.split("/").pop()}">${inner}</a>`;
    }
    return `<a href="${escapeHtml(path)}">${inner}</a>`;
  }
  // 申し込みは LP と同じく同じタブで開く
  if (SIGNUP_URL_PATTERN.test(href)) return `<a href="${escapeHtml(href)}" data-cta="${BODY_POSITION}">${inner}</a>`;
  if (LINE_URL_PATTERN.test(href)) {
    return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener" data-line-cta="${BODY_POSITION}">${inner}</a>`;
  }
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${inner}</a>`;
}

function richTextToHtml(richText) {
  return (richText || [])
    .map((item) => {
      let text = escapeHtml(item.plain_text).replace(/\n/g, "<br />");
      const ann = item.annotations || {};
      if (ann.code) text = `<code>${text}</code>`;
      if (ann.bold) text = `<strong>${text}</strong>`;
      if (ann.italic) text = `<em>${text}</em>`;
      if (ann.strikethrough) text = `<del>${text}</del>`;
      if (ann.underline) text = `<u>${text}</u>`;
      // Notion 内のページへのリンクは公開されていないので文字だけにする
      if (item.href && !isNotionUrl(item.href)) text = linkHtml(item.href, text);
      return text;
    })
    .join("");
}

function plainText(richText) {
  return (richText || []).map((item) => item.plain_text).join("");
}

// 本文の Notion の画像は、いちばん大きい縮小版（幅1280pxまでの WebP）を1つだけ出す。
// 本文の画像（.post-figure img）は画像そのものの幅で出す（width: 100% にしない）ので、srcset で「1280w」と書くと、
// 元が1280pxより小さい画像（縮小しないのでそのままの幅で返る）が小さく出てしまう。1つだけなら前と同じ大きさで出る
const BODY_IMAGE_WIDTH = Math.max(...IMAGE_WIDTHS);

function imageSource(block) {
  const image = block.image;
  if (image.type === "external" && /^https:\/\//.test(image.external.url)) return image.external.url;
  return `${imageProxyUrl(block.id)}&w=${BODY_IMAGE_WIDTH}`;
}

// 記事本文を HTML にする。目次用に h2 の一覧も返す。
function blocksToHtml(blocks, { skipImageId = "" } = {}) {
  const headings = [];
  let headingCount = 0;

  function heading(block, level) {
    const text = block[block.type].rich_text;
    headingCount += 1;
    const id = `sec-${headingCount}`;
    if (level === 2) headings.push({ id, text: plainText(text) });
    return `<h${level} id="${id}">${richTextToHtml(text)}</h${level}>`;
  }

  function children(block) {
    return block.children && block.children.length ? render(block.children) : "";
  }

  function renderBlock(block) {
    const value = block[block.type] || {};
    switch (block.type) {
      case "paragraph": {
        const inner = richTextToHtml(value.rich_text);
        return (inner ? `<p>${inner}</p>` : "") + children(block);
      }
      case "heading_1":
      case "heading_2":
        return heading(block, 2);
      case "heading_3":
        return heading(block, 3);
      case "quote":
        return `<blockquote><p>${richTextToHtml(value.rich_text)}</p>${children(block)}</blockquote>`;
      case "callout": {
        const icon = value.icon && value.icon.type === "emoji" ? `<span class="post-callout-icon" aria-hidden="true">${escapeHtml(value.icon.emoji)}</span>` : "";
        return `<div class="post-callout">${icon}<div><p>${richTextToHtml(value.rich_text)}</p>${children(block)}</div></div>`;
      }
      case "divider":
        return "<hr />";
      case "image": {
        if (block.id === skipImageId) return "";
        const caption = plainText(value.caption);
        const captionHtml = caption ? `<figcaption>${richTextToHtml(value.caption)}</figcaption>` : "";
        return `<figure class="post-figure"><img src="${escapeHtml(imageSource(block))}" alt="${escapeHtml(caption || "記事の図解")}" loading="lazy" decoding="async" />${captionHtml}</figure>`;
      }
      case "toggle":
        return `<details class="post-toggle"><summary>${richTextToHtml(value.rich_text)}</summary>${children(block)}</details>`;
      case "code":
        return `<pre class="post-code"><code>${escapeHtml(plainText(value.rich_text))}</code></pre>`;
      case "bookmark":
      case "embed":
      case "link_preview": {
        if (!value.url || isNotionUrl(value.url)) return "";
        const label = plainText(value.caption) || value.url;
        return `<p class="post-link">${linkHtml(value.url, escapeHtml(label))}</p>`;
      }
      case "table": {
        const rows = (block.children || []).filter((row) => row.type === "table_row");
        const body = rows
          .map((row, index) => {
            const tag = index === 0 && value.has_column_header ? "th" : "td";
            return `<tr>${row.table_row.cells.map((cell) => `<${tag}>${richTextToHtml(cell)}</${tag}>`).join("")}</tr>`;
          })
          .join("");
        return `<div class="post-table"><table>${body}</table></div>`;
      }
      case "column_list":
      case "column":
      case "synced_block":
        return children(block);
      default:
        return "";
    }
  }

  function render(list) {
    const parts = [];
    let openList = null;
    for (const block of list) {
      const listTag = block.type === "bulleted_list_item" ? "ul" : block.type === "numbered_list_item" ? "ol" : null;
      if (openList && listTag !== openList) {
        parts.push(`</${openList}>`);
        openList = null;
      }
      if (listTag) {
        if (!openList) {
          parts.push(`<${listTag}>`);
          openList = listTag;
        }
        parts.push(`<li>${richTextToHtml(block[block.type].rich_text)}${children(block)}</li>`);
        continue;
      }
      parts.push(renderBlock(block));
    }
    if (openList) parts.push(`</${openList}>`);
    return parts.join("");
  }

  return { html: render(blocks), headings };
}

module.exports = { DOWNLOADS, SITE_ORIGIN, blocksToHtml, escapeHtml, richTextToHtml };
