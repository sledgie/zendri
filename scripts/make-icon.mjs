// Writes the placeholder app icon (256×256 PNG): a teal rounded square with two subtitle bars.
import fs from "node:fs";
import zlib from "node:zlib";

const S = 256;
const px = Buffer.alloc(S * S * 4);
const inRound = (x, y, x0, y0, x1, y1, r) => {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r && x >= x0 && x <= x1 && y >= y0 && y <= y1;
};
for (let y = 0; y < S; y++)
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    let c = null;
    if (inRound(x, y, 8, 8, 248, 248, 52)) c = [79, 209, 192, 255];
    if (inRound(x, y, 48, 150, 208, 172, 11)) c = [4, 38, 34, 255];
    if (inRound(x, y, 76, 186, 180, 206, 10)) c = [4, 38, 34, 200];
    if (inRound(x, y, 58, 60, 198, 128, 16)) c = [4, 38, 34, 255];
    if (inRound(x, y, 70, 72, 186, 116, 10)) c = [79, 209, 192, 255];
    if (c) c.forEach((v, k) => (px[i + k] = v));
  }
const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);
const crc = (buf) => {
  let c, n, k, t = [];
  for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  c = 0xffffffff;
  for (const b of buf) c = t[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
fs.writeFileSync("electron/resources/icon.png", png);
console.log("wrote electron/resources/icon.png");
