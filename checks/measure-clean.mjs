// Removeailabel — measures the core product promise on the deployed preview:
// the downloaded copy no longer carries the metadata the scan struck off, is
// a valid file of the chosen format, and keeps the input's dimensions.
// 1. The real fixture photo (JPEG with EXIF kept) cleaned as JPEG: no APP1
//    EXIF, no APP11/JUMBF, no XMP packet; dimensions preserved.
// 2. A synthetic PNG with a planted `parameters` tEXt chunk (diffusion style):
//    the marker bytes must be gone from the cleaned PNG.
import { chromium, webkit } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import os from "node:os";
import path from "node:path";

const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:4173/";
let manifest = null;
try { manifest = JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES || "", "utf8")); } catch {}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function makeAiPng() {
  const W = 48, H = 48;
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let i = 0; i < H; i++) raw[i * (1 + W * 3)] = 0;
  const text = Buffer.concat([Buffer.from("parameters", "ascii"), Buffer.from([0]), Buffer.from("prompt: a teal square, ai-generated", "ascii")]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr), pngChunk("tEXt", text), pngChunk("IDAT", deflateSync(raw)), pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd9)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

const results = [];
const ok = (name, cond, value, unit, detail) => results.push({ name, ok: !!cond, value, unit, detail: String(detail).slice(0, 140) });

async function clean(page, file, format) {
  await page.goto(URL_, { waitUntil: "networkidle", timeout: 60000 });
  await page.setInputFiles('input[type="file"]', file);
  await page.waitForSelector('[data-capability="ai-label-remover"][data-state="ready"]', { timeout: 30000 });
  if (format) await page.selectOption('[data-tool-input="format"]', format);
  await page.click(".ral-primary");
  await page.waitForSelector('[data-capability="ai-label-remover"][data-state="success"]', { timeout: 480000 });
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    page.click("[data-tool-download]"),
  ]);
  const fp = path.join(os.tmpdir(), `ral-measure-${Date.now()}.out`);
  await dl.saveAs(fp);
  return readFileSync(fp);
}

async function main() {
  const browser = await (process.env.SHIPSITE_BROWSER === "webkit" ? webkit : chromium).launch();
  const page = await browser.newPage();
  let fixture = null;
  if (manifest?.dir) {
    const a = (manifest.assignments || []).find((x) => x.tool === "ai-label-remover");
    const fx = a && manifest.fixtures?.[a.fixture];
    if (fx) fixture = path.join(process.cwd(), manifest.dir, fx.file);
  }

  // 1. real photo, JPEG out
  if (fixture) {
    const inBytes = readFileSync(fixture);
    const inSize = jpegSize(inBytes);
    const out = await clean(page, fixture, "jpeg");
    const sigOk = out[0] === 0xff && out[1] === 0xd8;
    const text = out.toString("latin1");
    const hasExif = text.includes("Exif") || text.includes("http://ns.adobe.com/xap");
    const hasJumbf = out.includes(Buffer.from("jumb", "ascii")) || out.includes(Buffer.from("JUMBF", "ascii"));
    const outSize = jpegSize(out);
    ok("real photo cleaned to valid JPEG", sigOk, sigOk ? "FFD8" : "bad", "sig", `${out.length} bytes`);
    ok("EXIF + XMP gone from clean copy", !hasExif, hasExif ? "found" : "absent", "marker", "searched Exif / ns.adobe.com/xap");
    ok("C2PA JUMBF gone from clean copy", !hasJumbf, hasJumbf ? "found" : "absent", "marker", "searched jumb/JUMBF");
    ok("dimensions preserved",
      !!inSize && !!outSize && Math.abs(inSize.w - outSize.w) <= 1 && Math.abs(inSize.h - outSize.h) <= 1,
      outSize ? `${outSize.w}x${outSize.h}` : "unknown", "px",
      `input ${inSize ? `${inSize.w}x${inSize.h}` : "?"}`);
  }

  // 2. synthetic PNG with planted tEXt
  const plant = makeAiPng();
  const plantPath = path.join(os.tmpdir(), `ral-plant-${Date.now()}.png`);
  writeFileSync(plantPath, plant);
  const plantOut = await clean(page, plantPath, null);
  const pSigOk = plantOut[0] === 0x89 && plantOut.toString("ascii", 1, 4) === "PNG";
  const markerGone = !plantOut.includes(Buffer.from("parameters", "ascii")) && !plantOut.includes(Buffer.from("ai-generated", "ascii"));
  const pSize = pSigOk ? pngSize(plantOut) : null;
  ok("planted PNG cleaned to valid PNG", pSigOk, pSigOk ? "PNG" : "bad", "sig", `${plantOut.length} bytes`);
  ok("tEXt marker gone from clean copy", markerGone, markerGone ? "absent" : "found", "marker", "searched parameters / ai-generated");
  ok("planted PNG dimensions preserved", !!pSize && pSize.w === 48 && pSize.h === 48, pSize ? `${pSize.w}x${pSize.h}` : "unknown", "px", "input 48x48");

  await browser.close();
  for (const r of results) console.log("MEASURE " + JSON.stringify(r));
  process.exit(results.every((r) => r.ok) && results.length > 0 ? 0 : 1);
}
main().catch((e) => { console.error("MEASURE_FATAL", e); process.exit(1); });
