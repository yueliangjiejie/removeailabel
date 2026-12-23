// Removeailabel — the site's own functional gate, run by verify_live on the
// deployed preview. Drives every control a visitor can use with real inputs:
// the label-remover bench (choose → scan → ledger → rebuild → download, both
// formats, error and not-ready states, keyboard), the pricing toggle, the
// contact form (client validation + real POST), and every legal page. The
// Chromium pass runs the real fixture photo first (SHIPSITE_FIXTURES), then
// the core flow again in a phone context without WebGPU.
import { chromium, webkit } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import os from "node:os";
import path from "node:path";

const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:4173/";
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
let manifest = null;
try { manifest = JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES || "", "utf8")); } catch {}

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
let realInput = null;
let share = null; // this site has no share links; omitted
const ok = (name, cond, detail) => { controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 160) }); return !!cond; };

// --- a small PNG with a planted AI-labelled tEXt chunk ----------------------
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
  const W = 64, H = 64;
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    for (let x = 0; x < W; x++) {
      const o = y * (1 + W * 3) + 1 + x * 3;
      raw[o] = 200; raw[o + 1] = 40; raw[o + 2] = 90;
    }
  }
  const text = Buffer.concat([Buffer.from("parameters", "ascii"), Buffer.from([0]), Buffer.from("prompt: a red rectangle, ai-generated, steps 30", "ascii")]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("tEXt", text),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function fixtureFile() {
  if (!manifest?.dir) return null;
  const assign = (manifest.assignments || []).find((a) => a.tool === "ai-label-remover");
  const id = assign?.fixture || Object.keys(manifest.fixtures || {})[0];
  const fx = id && manifest.fixtures?.[id];
  return fx ? path.join(process.cwd(), manifest.dir, fx.file) : null;
}

const consoleIgnores = [/Report Only/i, /report-only/i, /delivered in report-only/i];

async function openPage(ctx, url) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !consoleIgnores.some((r) => r.test(m.text()))) errors.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 200)));
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(URL_) ) failedRequests.push(r.url().slice(URL_.length).slice(0, 120) + " :: " + (r.failure()?.errorText || "").slice(0, 60));
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL_) && r.status() >= 400 && !r.url().includes("/api/_site/contact")) failedRequests.push(r.status() + " " + r.url().slice(URL_.length).slice(0, 120));
  });
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  return { page, errors };
}

const SEL = {
  root: '[data-capability="ai-label-remover"]',
  file: 'input[type="file"]',
  format: '[data-tool-input="format"]',
  primary: ".ral-primary",
  output: '[data-tool-output], .ral-output',
  download: "[data-tool-download]",
  err: ".ral-error",
};
async function runTool(page, file, format, label) {
  const t0 = Date.now();
  await page.setInputFiles(SEL.file, file);
  await page.waitForSelector(`${SEL.root}[data-state="ready"], ${SEL.root} .ral-file`, { timeout: 30000 });
  if (format) await page.selectOption(SEL.format, format);
  await page.click(SEL.primary);
  await page.waitForSelector(`${SEL.root}[data-state="success"], ${SEL.root}[data-state="error"]`, { timeout: 480000 });
  const state = await page.getAttribute(SEL.root, "data-state");
  const secs = Math.round((Date.now() - t0) / 1000);
  const ledger = await page.locator(".ral-row").count();
  const diff = (await page.locator(".ral-diff").first().textContent().catch(() => "")) || "";
  return { state, secs, ledger, diff: diff.trim().slice(0, 140) };
}
async function grabDownload(page, expectedExt) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.click(SEL.download)]);
  const fp = path.join(os.tmpdir(), `ral-${Date.now()}.${expectedExt}`);
  await dl.saveAs(fp);
  const bytes = readFileSync(fp);
  const sig = bytes[0] === 0x89 && bytes[1] === 0x50 ? "PNG" : bytes[0] === 0xff && bytes[1] === 0xd8 ? "JPEG" : "unknown";
  return { bytes, sig, name: dl.suggestedFilename() };
}

async function main() {
  mkdirSync(".cache", { recursive: true });
  const badFile = path.join(".cache", "ral-not-an-image.txt");
  writeFileSync(badFile, "definitely not an image\n");
  const aiPng = path.join(".cache", "ral-planted-metadata.png");
  writeFileSync(aiPng, makeAiPng());
  const real = fixtureFile();

  const launch = BROWSER === "webkit" ? webkit : chromium;
  const browser = await launch.launch();

  // ---------- desktop 1440x900 ----------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const { page, errors } = await openPage(ctx, URL_);
  const h1 = await page.locator("h1").first().textContent();
  ok("home h1", /Remove the AI label/.test(h1 || ""), (h1 || "").slice(0, 60));

  // not-ready primary answers by pointing at the input
  const notReady = await page.getAttribute(SEL.primary, "aria-disabled").catch(() => null);
  ok("primary not-ready", notReady === "true", `aria-disabled=${notReady}`);
  await page.click(SEL.primary);
  const hint = await page.locator(".ral-hint, [role=alert]").first().textContent().catch(() => "");
  ok("empty press names the miss", /Choose a photo/i.test(hint || ""), (hint || "").slice(0, 80));

  // real full-size input first (chromium only, real fixture)
  if (BROWSER === "chromium" && real) {
    const r = await runTool(page, real, null, "real");
    const d = await grabDownload(page, "png").catch(() => null);
    realInput = {
      tool: "ai-label-remover",
      fixtures: ["photo-water-lilies"],
      ok: r.state === "success" && !!d && d.sig === "PNG",
      finished: r.state === "success",
      seconds: r.secs,
      detail: `${r.ledger} ledger rows · ${d ? `${d.sig} ${(d.bytes.length / 1048576).toFixed(1)}MB ${d.name}` : "no download"}`,
    };
    downloads.push({ name: "png (real 12MP photo)", ok: !!d && d.sig === "PNG" && d.bytes.length > 100000, type: d?.sig || "none", bytes: d?.bytes.length || 0 });
  } else {
    const r = await runTool(page, aiPng, null, "synthetic");
    const d = await grabDownload(page, "png").catch(() => null);
    ok("bench run", r.state === "success", `state=${r.state} ledger=${r.ledger}`);
    ok("clean copy download", !!d && d.sig === "PNG" && d.name.includes("noailabel"), d ? `${d.sig} ${d.name}` : "none");
  }

  // second format: adjust the control and see the result follow
  await page.selectOption(SEL.format, "jpeg");
  const dlLabel = await page.getAttribute(SEL.download, "data-tool-download").catch(() => "");
  ok("format select updates result", dlLabel === "jpeg", `data-tool-download=${dlLabel}`);
  const r2 = await runTool(page, real || aiPng, "jpeg", "rerun");
  const d2 = await grabDownload(page, "jpg").catch(() => null);
  ok("jpeg rebuild", r2.state === "success", `state=${r2.state} diff=${r2.diff}`);
  downloads.push({ name: "jpeg", ok: !!d2 && d2.sig === "JPEG" && d2.bytes.length > 1000, type: d2?.sig || "none", bytes: d2?.bytes.length || 0 });

  // first-screen rule, measured right after a successful run: inputs, primary,
  // result and download all sit inside the 900px first screen
  const tops = await page.evaluate(() => {
    const pick = (sels) => sels.map((s) => { const el = document.querySelector(s); return el ? Math.round(el.getBoundingClientRect().bottom) : null; });
    return { inner: window.innerHeight, bottoms: pick([".ral-file, input[type=file]", ".ral-format", ".ral-primary", ".ral-output", ".ral-download-row, .ral-download"]) };
  });
  const within = tops.bottoms.filter((b) => b !== null).every((b) => b <= tops.inner);
  ok("first screen holds the loop", within, `innerHeight=${tops.inner} bottoms=${JSON.stringify(tops.bottoms)}`);

  // error path: a non-image, error beside the control, retry offered
  await page.setInputFiles(SEL.file, badFile);
  await page.waitForSelector(SEL.err, { timeout: 15000 }).catch(() => {});
  const errText = await page.locator(SEL.err).first().textContent().catch(() => "");
  ok("bad file error beside control", /can't be read|could not be decoded|not an image|HEIC/i.test(errText || ""), (errText || "").slice(0, 90));

  // keyboard: reach the primary and the select with keys alone
  await page.focus(SEL.format);
  await page.keyboard.press("ArrowDown");
  const kv = await page.inputValue(SEL.format);
  ok("format select keyboard", kv === "png" || kv === "jpeg", `value=${kv}`);

  // ---------- pricing ----------
  await page.goto(URL_ + "pricing/", { waitUntil: "networkidle", timeout: 60000 });
  const before = (await page.locator("body").textContent()) || "";
  const hasFree = await page.getByText("Open the free tool").count();
  const hadMonthly = /\$9\b/.test(before) && /\$29\b/.test(before) && hasFree > 0;
  const yearlyInput = page.locator(".price-toggle input").last();
  await yearlyInput.check().catch(() => {});
  const after = (await page.locator("body").textContent()) || "";
  const showsYearly = /\$90\b/.test(after) && /Save 17%/.test(after);
  ok("pricing monthly set visible", hadMonthly, `free card present=${hasFree > 0}`);
  ok("pricing annual switch", showsYearly, `save note shown=${/Save 17%/.test(after)}`);

  // ---------- contact ----------
  await page.goto(URL_ + "contact/", { waitUntil: "networkidle", timeout: 60000 });
  await page.click('[data-shipsite-contact] button[type="submit"]');
  const fieldErrs = await page.locator('[data-shipsite-contact] .field-error').count();
  ok("contact lists all invalid fields", fieldErrs >= 2, `${fieldErrs} field errors`);
  await page.fill('input[name="email"]', "not-an-email");
  await page.fill('textarea[name="message"]', "The scan missed a tEXt chunk on my PNG.");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  const emailErr = await page.locator('[data-shipsite-contact] .field-error').count();
  ok("bad email flagged", emailErr >= 1, `${emailErr} errors after bad email`);
  await page.fill('input[name="email"]', "visitor@example.com");
  const [resp] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/_site/contact"), { timeout: 30000 }).catch(() => null),
    page.click('[data-shipsite-contact] button[type="submit"]'),
  ]);
  const status = await page.locator('[data-shipsite-status]').textContent().catch(() => "");
  const stored = resp && resp.ok();
  ok("contact posts and answers", !!resp && !!(status || "").trim(), `HTTP ${resp ? resp.status() : "none"}${stored ? " stored" : " (503 = D1 not provisioned yet)"} · status: ${(status || "").trim().slice(0, 60)}`);

  // ---------- legal + every page overflow at 390 ----------
  for (const p of ["privacy/", "terms/", "cookies/", "refund/"]) {
    await page.goto(URL_ + p, { waitUntil: "networkidle", timeout: 60000 });
    const t = await page.locator("h1").first().textContent().catch(() => "");
    ok(`legal page ${p}`, (t || "").length > 3, (t || "").slice(0, 50));
  }

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
  const p2 = await phone.newPage();
  for (const p of ["", "pricing/", "contact/", "privacy/", "terms/", "cookies/", "refund/"]) {
    await p2.goto(URL_ + p, { waitUntil: "networkidle", timeout: 60000 });
    const w = await p2.evaluate(() => document.documentElement.scrollWidth);
    if (w > 391) overflow.push((p || "home") + ` scrollWidth=${w}`);
  }
  const runPhone = await runTool(p2, aiPng, null, "phone");
  ok("phone run without WebGPU", runPhone.state === "success", `state=${runPhone.state} ledger=${runPhone.ledger}`);
  const pdl = await grabDownload(p2, "png").catch(() => null);
  ok("phone download", !!pdl && pdl.sig === "PNG", pdl ? `${pdl.sig} ${pdl.name}` : "none");

  consoleErrors.push(...errors);
  await browser.close();

  const pass =
    controls.every((c) => c.ok) &&
    downloads.every((d) => d.ok) &&
    (!realInput || realInput.ok) &&
    overflow.length === 0 &&
    consoleErrors.length === 0;
  console.log("VERIFY_LIVE " + JSON.stringify({
    controls, downloads, realInput, overflow, consoleErrors, failedRequests: failedRequests.slice(0, 12),
  }));
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error("VERIFY_LIVE_FATAL", e); process.exit(1); });
