"use strict";

// ブログの画像の縮小版（/api/notion-image?id=…&w=640|960|1280）を WebP にする。
// sharp（libvips を含めて数十MB）を読むのは api/notion-image.js だけ。handlers.js からは読まない
// （読むと、一覧・記事・フィード・サイトマップの関数にも sharp が同梱される。tests/blog.test.cjs が確かめる）。
// vercel.json の functions["api/notion-image.js"].includeFiles で、sharp の本体（node_modules/@img/**）を同梱する。

const WEBP_QUALITY = 72;

// sharp が入っていない環境（テスト・ローカル）でも落とさず、元の画像を返す
function loadSharp() {
  try {
    return require("sharp");
  } catch {
    return null;
  }
}

// 縮小できないとき（sharp が無い・GIF や SVG・変換の失敗）は null を返す。呼び出し側は元の画像をそのまま返す
function createImageResizer({ sharp: getSharp = loadSharp } = {}) {
  return async function resizeToWebp(body, type, width) {
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const sharp = getSharp();
    if (!sharp) return null;
    try {
      return await sharp(body).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: WEBP_QUALITY }).toBuffer();
    } catch (error) {
      console.error("[blog] 画像を縮小できませんでした", error);
      return null;
    }
  };
}

module.exports = { WEBP_QUALITY, createImageResizer, resizeToWebp: createImageResizer() };
