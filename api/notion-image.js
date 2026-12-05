"use strict";

const { createHandlers } = require("./_lib/blog/handlers");
// 縮小版（?w=）の変換。sharp はこの関数だけに同梱する（api/_lib/blog/image-resize.js）
const { resizeToWebp } = require("./_lib/blog/image-resize");
const { getStoreFromEnv } = require("./_lib/blog/notion");

module.exports = createHandlers(getStoreFromEnv, { resizeImage: resizeToWebp }).image;
