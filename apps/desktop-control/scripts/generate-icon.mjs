import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../build");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function makeIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  const rCorner = size * 0.22;
  const cx = size / 2;
  const cy = size / 2;
  const margin = size * 0.08;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(Math.abs(x + 0.5 - cx) - (size / 2 - rCorner), 0);
      const dy = Math.max(Math.abs(y + 0.5 - cy) - (size / 2 - rCorner), 0);
      const dist = Math.hypot(dx, dy) - rCorner;
      if (dist > 0.5) continue;
      const aa = dist > -0.5 ? Math.round((0.5 - dist) * 255) : 255;

      const inInner = x >= margin && x < size - margin && y >= margin && y < size - margin;
      if (!inInner) {
        setPx(x, y, 0x18, 0x1c, 0x20, aa); // Obsidian
      } else {
        setPx(x, y, 0x78, 0x00, 0x37, aa); // Deep Berry
      }
    }
  }

  const fillRect = (fx, fy, fw, fh, r, g, b) => {
    const x0 = Math.round(fx * size);
    const y0 = Math.round(fy * size);
    const x1 = Math.round((fx + fw) * size);
    const y1 = Math.round((fy + fh) * size);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) setPx(x, y, r, g, b, 255);
    }
  };

  // Alabaster skyline towers + Blush base + Beacon dot
  fillRect(0.22, 0.5, 0.14, 0.3, 0xf7, 0xf9, 0xff);
  fillRect(0.41, 0.34, 0.18, 0.46, 0xf7, 0xf9, 0xff);
  fillRect(0.64, 0.44, 0.14, 0.36, 0xf7, 0xf9, 0xff);
  fillRect(0.18, 0.78, 0.64, 0.05, 0xff, 0xb1, 0xc3);
  fillRect(0.46, 0.42, 0.08, 0.06, 0x18, 0x1c, 0x20);
  fillRect(0.46, 0.54, 0.08, 0.06, 0x18, 0x1c, 0x20);
  fillRect(0.46, 0.66, 0.08, 0.06, 0x18, 0x1c, 0x20);

  const bx = cx;
  const by = size * 0.22;
  const br = Math.max(1.5, size * 0.055);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (Math.hypot(x + 0.5 - bx, y + 0.5 - by) <= br) {
        setPx(x, y, 0xff, 0xb1, 0xc3, 255);
      }
    }
  }

  const rawRows = [];
  for (let y = 0; y < size; y++) {
    rawRows.push(Buffer.from([0]));
    rawRows.push(rgba.subarray(y * size * 4, (y + 1) * size * 4));
  }
  const idat = zlib.deflateSync(Buffer.concat(rawRows), { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(outDir, { recursive: true });
const sizes = [16, 32, 48, 256];
const pngs = sizes.map((size) => ({ size, buf: makeIconPng(size) }));
fs.writeFileSync(path.join(outDir, "icon.png"), pngs[pngs.length - 1].buf);

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);

let offset = 6 + pngs.length * 16;
const entries = pngs.map(({ size, buf }) => {
  const e = Buffer.alloc(16);
  e[0] = size >= 256 ? 0 : size;
  e[1] = size >= 256 ? 0 : size;
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(buf.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += buf.length;
  return e;
});

const ico = Buffer.concat([header, ...entries, ...pngs.map((p) => p.buf)]);
fs.writeFileSync(path.join(outDir, "icon.ico"), ico);
console.log(`Generated ${path.join(outDir, "icon.png")} (${pngs[pngs.length - 1].buf.length} B) and icon.ico (${ico.length} B)`);
