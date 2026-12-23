"use client";

/**
 * The ai-label-remover tool: an in-browser darkroom bench.
 *
 * The visitor picks a photo; the bench reads the file's bytes, lists every
 * removable metadata field it carries (the ledger, one line at a time), then
 * rebuilds the image on a canvas — pixels in, metadata out — and hands over a
 * clean copy. Nothing is uploaded: FileReader and canvas encoding only.
 *
 * DOM contract (QA drives through it):
 *   root   [data-capability="ai-label-remover"][data-operation][data-state]
 *   inputs [data-tool-input="image" | "format"]   (format opens on "png")
 *   output [data-tool-output] — the primary action (a press answers here),
 *          the idle line, the ledger, the pixel-diff confirmation and the
 *          download once cleaned.
 */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, DragEvent, FormEvent } from "react";
import { formatMessage } from "@/lib/ui-strings";

type Strings = Record<string, string>;

type FoundField = { key: string; value?: string };
type ScanRow = { id: string; containerKey: string; fields: FoundField[]; extra: number };
type Fmt = "png" | "jpeg";
type CleanResult = {
  url: string; name: string; size: number; width: number; height: number;
  diff: number; total: number; format: Fmt;
};
type Stage = "empty" | "scanning" | "ready" | "cleaning" | "cleaned" | "error";

const GENERATORS = [
  "stable diffusion", "stablediffusion", "midjourney", "dall-e", "openai",
  "adobe firefly", "comfyui", "automatic1111", "invokeai", "flux.1", "sora",
  "imagen", "ideogram", "leonardo.ai", "runwayml", "generativeai",
  "trainedalgorithmicuse", "compositewithtrainedalgorithmicmedia", "novelai",
];

const MAX_FIELDS = 8;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const latin = (b: Uint8Array, start: number, len: number): string => {
  let s = "";
  const end = Math.min(start + len, b.length);
  for (let i = start; i < end; i++) { const c = b[i]; if (c === undefined) break; s += String.fromCharCode(c); }
  return s;
};
const indexOf0 = (b: Uint8Array, start: number, end: number): number => {
  for (let i = start; i < end; i++) if (b[i] === 0) return i;
  return -1;
};
const cleanValue = (s: string): string =>
  s.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, 64);
const latinText = (bytes: Uint8Array, cap = 12_000_000): string => {
  try { return new TextDecoder("iso-8859-1").decode(bytes.subarray(0, cap)); }
  catch { return latin(bytes, 0, Math.min(bytes.length, cap)); }
};
const fmtBytes = (n: number): string =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} kB`;

/* ---------- byte scanners (real parsers, not string luck) ---------- */

function scanPng(b: Uint8Array, text: string): ScanRow[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const textFields: FoundField[] = [];
  const exifFields: FoundField[] = [];
  let c2pa = false;
  let pos = 8;
  while (pos + 12 <= b.length) {
    const len = dv.getUint32(pos);
    const type = latin(b, pos + 4, 4);
    if (!/^[a-zA-Z]{4}$/.test(type)) break;
    const dataStart = pos + 8;
    const dataEnd = Math.min(dataStart + len, b.length);
    if (type === "tEXt" || type === "iTXt" || type === "zTXt") {
      const nul = indexOf0(b, dataStart, dataEnd);
      if (nul > dataStart) {
        const key = cleanValue(latin(b, dataStart, nul - dataStart));
        let value = "";
        if (type === "tEXt") value = cleanValue(latin(b, nul + 1, Math.min(dataEnd - nul - 1, 80)));
        else value = type === "zTXt" ? "compressed text record" : "international text record";
        if (key) textFields.push({ key, value });
      }
    } else if (type === "eXIf") {
      exifFields.push(...parseTiff(b, dataStart));
    } else if (type === "caBX") {
      c2pa = true;
    }
    if (type === "IEND") break;
    pos = dataEnd + 4;
  }
  const rows: ScanRow[] = [];
  if (textFields.length) rows.push({ id: "pngtext", containerKey: "containerPngText", fields: textFields.slice(0, MAX_FIELDS), extra: Math.max(0, textFields.length - MAX_FIELDS) });
  if (exifFields.length) rows.push({ id: "exif", containerKey: "containerExifChunk", fields: exifFields.slice(0, MAX_FIELDS), extra: Math.max(0, exifFields.length - MAX_FIELDS) });
  if (c2pa) rows.push({ id: "c2pa", containerKey: "containerCabx", fields: [{ key: "JUMBF manifest store", value: "C2PA content credentials" }], extra: 0 });
  const gens = findGenerators(text);
  if (gens.length) rows.push({ id: "gen", containerKey: "containerGen", fields: gens.slice(0, MAX_FIELDS), extra: Math.max(0, gens.length - MAX_FIELDS) });
  return rows;
}

function scanJpeg(b: Uint8Array, text: string): ScanRow[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const starts = (off: number, s: string): boolean => latin(b, off, s.length) === s;
  const exifFields: FoundField[] = [];
  const xmpFields: FoundField[] = [];
  let c2pa = false; let photoshop = false;
  const comments: FoundField[] = [];
  let pos = 2;
  while (pos + 4 <= b.length) {
    if (b[pos] !== 0xff) { pos += 1; continue; }
    const marker = b[pos + 1];
    if (marker === undefined) break;
    if (marker === 0xd8 || marker === 0x01 || marker === 0xff || (marker >= 0xd0 && marker <= 0xd7)) { pos += 2; continue; }
    if (marker === 0xda || marker === 0xd9) break; // image data starts; metadata lives before it
    if (pos + 4 > b.length) break;
    const segLen = dv.getUint16(pos + 2);
    const dataStart = pos + 4;
    const dataEnd = pos + 2 + segLen;
    if (segLen < 2 || dataEnd > b.length) break;
    if (marker === 0xe1 && starts(dataStart, "Exif")) {
      exifFields.push(...parseTiff(b, dataStart + 6));
    } else if (marker === 0xe1 && starts(dataStart, "https://ns.adobe.com/xap/1.0/")) {
      const off = dataStart + 29;
      xmpFields.push(...xmpProperties(latin(b, off, Math.min(dataEnd - off, 240_000))));
    } else if (marker === 0xeb && starts(dataStart, "JUMBF")) {
      c2pa = true;
    } else if (marker === 0xed && starts(dataStart, "Photoshop 3.0")) {
      photoshop = true;
    } else if (marker === 0xfe) {
      const snippet = cleanValue(latin(b, dataStart, Math.min(segLen - 2, 80)));
      if (snippet) comments.push({ key: "comment", value: snippet });
    }
    pos = dataEnd;
  }
  const rows: ScanRow[] = [];
  if (exifFields.length) rows.push({ id: "exif", containerKey: "containerExif", fields: exifFields.slice(0, MAX_FIELDS), extra: Math.max(0, exifFields.length - MAX_FIELDS) });
  if (xmpFields.length) rows.push({ id: "xmp", containerKey: "containerXmp", fields: xmpFields.slice(0, MAX_FIELDS), extra: Math.max(0, xmpFields.length - MAX_FIELDS) });
  if (c2pa) rows.push({ id: "c2pa", containerKey: "containerC2pa", fields: [{ key: "JUMBF manifest store", value: "C2PA content credentials" }], extra: 0 });
  if (photoshop) rows.push({ id: "photoshop", containerKey: "containerPhotoshop", fields: [{ key: "IPTC/XMP block", value: "Photoshop image resources" }], extra: 0 });
  if (comments.length) rows.push({ id: "comment", containerKey: "containerComment", fields: comments.slice(0, MAX_FIELDS), extra: Math.max(0, comments.length - MAX_FIELDS) });
  const gens = findGenerators(text);
  if (gens.length) rows.push({ id: "gen", containerKey: "containerGen", fields: gens.slice(0, MAX_FIELDS), extra: Math.max(0, gens.length - MAX_FIELDS) });
  return rows;
}

/** Minimal TIFF reader: IFD0, the EXIF sub-IFD, GPS presence, common fields. */
function parseTiff(b: Uint8Array, tiffStart: number): FoundField[] {
  const fields: FoundField[] = [];
  if (tiffStart + 8 > b.length) return fields;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const order = dv.getUint16(tiffStart);
  const le = order === 0x4949;
  if (!le && order !== 0x4d4d) return fields;
  const r16 = (o: number): number => dv.getUint16(o, le);
  const r32 = (o: number): number => dv.getUint32(o, le);
  const sizes: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const asciiAt = (o: number, n: number): string => cleanValue(latin(b, o, n));
  const readIfd = (offset: number, depth: number): void => {
    if (depth > 2 || tiffStart + offset + 2 > b.length) return;
    const base = tiffStart + offset;
    const count = r16(base);
    if (count === 0 || count > 512) return;
    for (let i = 0; i < count; i++) {
      const entry = base + 2 + i * 12;
      if (entry + 12 > b.length) return;
      const tag = r16(entry);
      const type = r16(entry + 2);
      const n = r32(entry + 4);
      const unit = sizes[type] ?? 1;
      const size = unit * n;
      const valuePos = size <= 4 ? entry + 8 : tiffStart + r32(entry + 8);
      if (tag === 0x8769 && type === 4 && n >= 1) { readIfd(r32(entry + 8), depth + 1); continue; }
      let field: FoundField | null = null;
      if (tag === 0x010f && (type === 2 || type === 7)) field = { key: "Make", value: asciiAt(valuePos, size) };
      else if (tag === 0x0110 && (type === 2 || type === 7)) field = { key: "Model", value: asciiAt(valuePos, size) };
      else if (tag === 0x0131 && type === 2) field = { key: "Software", value: asciiAt(valuePos, size) };
      else if (tag === 0x0132 && type === 2) field = { key: "DateTime", value: asciiAt(valuePos, size) };
      else if (tag === 0x8298 && type === 2) field = { key: "Copyright", value: asciiAt(valuePos, size) };
      else if (tag === 0x9286 && type === 7) field = { key: "UserComment", value: asciiAt(valuePos, Math.min(size, 72)) };
      else if (tag === 0x8825 && type === 4) field = { key: "GPS IFD", value: "location data present" };
      if (field && field.value) fields.push(field);
      if (fields.length >= MAX_FIELDS) return;
    }
  };
  readIfd(r32(tiffStart + 4), 0);
  return fields;
}

function xmpProperties(packet: string): FoundField[] {
  const fields: FoundField[] = [];
  const seen = new Set<string>();
  const re = /([A-Za-z][A-Za-z0-9_.:-]*?)\s*=\s*["']/g;
  let m: RegExpExecArray | null;
  let total = 0;
  while ((m = re.exec(packet))) {
    total += 1;
    const name = m[1];
    if (!seen.has(name) && fields.length < MAX_FIELDS) { seen.add(name); fields.push({ key: name }); }
  }
  return fields; // extra counted by caller via fields length cap; keep simple
}

function findGenerators(text: string): FoundField[] {
  const lower = text.toLowerCase();
  const found: FoundField[] = [];
  for (const name of GENERATORS) {
    if (lower.includes(name)) found.push({ key: "string", value: name });
  }
  return found;
}

/* ---------- decode / rebuild / diff ---------- */

class ToolError extends Error {
  constructor(readonly code: string) { super(code); }
}

async function decodeImage(file: File | Blob, heic = false): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file); }
  catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch (err) {
      if (heic) throw new ToolError("heic_unreadable");
      throw err;
    } finally { URL.revokeObjectURL(url); }
  }
}

function drawToCanvas(src: ImageBitmap | HTMLImageElement, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new ToolError("encode_failed");
  ctx.drawImage(src as CanvasImageSource, 0, 0);
  return canvas;
}

async function encodeCanvas(canvas: HTMLCanvasElement, format: Fmt): Promise<Blob> {
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
  if (!blob || blob.size === 0) throw new ToolError("encode_failed");
  return blob;
}

function diffPixels(a: HTMLCanvasElement, b: HTMLCanvasElement): number {
  const ctxA = a.getContext("2d"); const ctxB = b.getContext("2d");
  if (!ctxA || !ctxB) throw new ToolError("encode_failed");
  const dataA = ctxA.getImageData(0, 0, a.width, a.height).data;
  const dataB = ctxB.getImageData(0, 0, b.width, b.height).data;
  let diff = 0;
  for (let i = 0; i < dataA.length; i++) if (dataA[i] !== dataB[i]) diff += 1;
  return diff;
}

function isHeicFile(file: File): boolean {
  return /image\/hei[cf]$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

const downloadName = (name: string, format: Fmt): string => {
  const base = name.replace(/\.[^.]+$/, "") || "image";
  return `${base}-noailabel.${format === "png" ? "png" : "jpg"}`;
};

const ROW_LABEL: Record<string, string> = {
  c2pa: "rowC2pa", xmp: "rowXmp", exif: "rowExif", gen: "rowGen",
  pngtext: "rowPngText", comment: "rowComment", photoshop: "rowPhotoshop",
};

export default function LabelRemover({ strings: t }: { strings: Strings }) {
  const [stage, setStage] = useState<Stage>("empty");
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [revealed, setRevealed] = useState(0);
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);
  const [format, setFormat] = useState<Fmt>("png");
  const [result, setResult] = useState<CleanResult | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [askedToChoose, setAskedToChoose] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const pendingRunRef = useRef(false);
  const runIdRef = useRef(0);
  const urlsRef = useRef<string[]>([]);
  const formatRef = useRef<Fmt>(format);
  formatRef.current = format;

  useEffect(() => () => { urlsRef.current.forEach((u) => URL.revokeObjectURL(u)); }, []);

  const state = stage === "scanning" || stage === "cleaning" ? "working"
    : stage === "cleaned" ? "success" : stage === "error" ? "error"
    : stage === "empty" && askedToChoose ? "success" : "idle";
  const primaryLabel = stage === "scanning" ? t.primaryScan
    : stage === "cleaning" ? t.primaryClean
    : stage === "error" ? t.primaryRetry
    : t.primaryIdle;
  const errorText = error ?? "";

  const onPick = async (file: File): Promise<void> => {
    const run = ++runIdRef.current;
    pendingRunRef.current = false;
    setFileMeta({ name: file.name, size: file.size });
    setRows([]); setRevealed(0); setResult(null); setError(null); setHint(null);
    setStage("scanning"); setProgress(4);
    const url = URL.createObjectURL(file);
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [url];
    setOriginalUrl(url);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (runIdRef.current !== run) return;
      const sig = latin(bytes, 0, 12);
      const isPng = bytes.length > 8 && dv32(bytes) === 0x89504e47;
      const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
      const isHeic = sig.slice(4, 8) === "ftyp";
      if (!isPng && !isJpeg && !isHeic) throw new ToolError("unsupported_type");
      const text = latinText(bytes);
      const found = isPng ? scanPng(bytes, text) : isJpeg ? scanJpeg(bytes, text) : [];
      if (!isPng && !isJpeg && isHeic && found.length === 0) {
        // Browsers without a HEIC decoder fail at the decode stage; treat that there.
      }
      if (runIdRef.current !== run) return;
      setRows(found);
      setProgress(12);
      for (let i = 0; i < found.length; i++) {
        await sleep(130);
        if (runIdRef.current !== run) return;
        setRevealed(i + 1);
        setProgress(12 + Math.round(((i + 1) / found.length) * 78));
      }
      if (found.length === 0) { await sleep(300); if (runIdRef.current !== run) return; }
      setProgress(100);
      setStage("ready");
      if (pendingRunRef.current) {
        pendingRunRef.current = false;
        void runClean(formatRef.current);
      }
    } catch (err) {
      if (runIdRef.current !== run) return;
      setStage("error");
      setError(messageFor(err, t));
    }
  };

  const runClean = async (format2: Fmt): Promise<void> => {
    const input = inputRef.current?.files?.[0];
    if (!input) return;
    const run = ++runIdRef.current;
    setError(null); setHint(null);
    setStage("cleaning"); setBusyProgress(15);
    try {
      const source = await decodeImage(input, isHeicFile(input));
      if (runIdRef.current !== run) return;
      setProgress(35);
      const width = "width" in source ? source.width : 0;
      const height = "height" in source ? source.height : 0;
      if (!width || !height) throw new ToolError("decode_failed");
      const c1 = drawToCanvas(source, width, height);
      if ("close" in source) { try { source.close(); } catch { /* not closable */ } }
      setProgress(55);
      const blob = await encodeCanvas(c1, format2);
      if (runIdRef.current !== run) return;
      setProgress(75);
      const recheck = await decodeImage(blob);
      const c2 = drawToCanvas(recheck, width, height);
      setProgress(90);
      const diff = diffPixels(c1, c2);
      if (runIdRef.current !== run) return;
      setProgress(100);
      c1.width = 1; c1.height = 1; c2.width = 1; c2.height = 1;
      const url = URL.createObjectURL(blob);
      urlsRef.current.push(url);
      setResult({ url, name: downloadName(input.name, format2), size: blob.size, width, height, diff, total: width * height * 4, format: format2 });
      setStage("cleaned");
      requestAnimationFrame(() => {
        resultRef.current?.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "nearest" });
      });
    } catch (err) {
      if (runIdRef.current !== run) return;
      setStage("error");
      setError(messageFor(err, t));
    }
  };

  const setBusyProgress = (v: number): void => setProgress(v);

  const onSubmit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    if (stage === "cleaning") return;
    if (stage === "scanning") {
      // A press during the scan queues the clean for when the ledger is done.
      pendingRunRef.current = true;
      return;
    }
    if (stage === "empty" || !fileMeta) {
      setAskedToChoose(true);
      setHint(t.needFile);
      inputRef.current?.focus();
      return;
    }
    void runClean(formatRef.current);
  };

  const onFormatChange = (value: string): void => {
    const next = value === "jpeg" ? "jpeg" : "png";
    setFormat(next);
    if (stage === "cleaned") void runClean(next);
  };

  const dragProps = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setDragOver(true); },
    onDragEnter: (e: DragEvent) => { e.preventDefault(); setDragOver(true); },
    onDragLeave: () => setDragOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault(); setDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) void onPick(file);
    },
  };

  const showLedger = rows.length > 0 || ((stage === "ready" || stage === "cleaned" || stage === "cleaning") && fileMeta !== null);

  return (
    <section
      id="tool"
      className="ss-tool ral-bench"
      data-capability="ai-label-remover"
      data-operation="clean"
      data-state={state}
      data-error={error ? errorReasonCode(error) : undefined}
      data-stage={stage}
      aria-labelledby="tool-title"
    >
      <h2 id="tool-title" className="ral-sr-only">{t.benchTitle}</h2>
      <form className="ral-form" onSubmit={onSubmit} noValidate>
        <div className="ss-tool-body" data-split="">
          <div className="ss-tool-part ss-stack ral-form-side">
            <div className={`ss-drop ral-drop${dragOver ? " is-over" : ""}`} data-over={dragOver || undefined} {...dragProps}>
              <input
                ref={inputRef}
                id="ral-image"
                data-tool-input="image"
                className="ral-file-input"
                type="file"
                accept="image/png,image/jpeg,image/heic,image/heif"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPick(f); }}
              />
              <label htmlFor="ral-image" className="ral-drop-label">
                <svg className="ral-drop-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M12 16V5m0 0l-4 4m4-4l4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                {fileMeta ? (
                  <span className="ral-file">
                    <span className="ral-file-name">{fileMeta.name}</span>
                    <span className="ss-quiet ral-file-meta">{fmtBytes(fileMeta.size)} · {t.chooseOther}</span>
                  </span>
                ) : (
                  <>
                    <span className="ral-drop-title">{t.chooseLabel}</span>
                    <span className="ss-quiet">{t.dropHere}</span>
                  </>
                )}
              </label>
            </div>
            <div className="ss-field ral-format">
              <label className="ss-label" htmlFor="ral-format">{t.formatLabel}</label>
              <div className="ss-select-wrap">
                <select id="ral-format" data-tool-input="format" className="ss-select" value={format} onChange={(e) => onFormatChange(e.target.value)}>
                  <option value="png">{t.formatPng}</option>
                  <option value="jpeg">{t.formatJpeg}</option>
                </select>
              </div>
            </div>
          </div>
        <div role="group" ref={outputRef} className="ss-tool-part ral-output" data-tool-output="" aria-label={t.outputRegion}>
          <div className="ss-action ral-action">
            <button
              type="submit"
              data-jtbd-action="clean"
              className={`ss-primary ral-primary${stage === "empty" ? " is-not-ready" : ""}`}
              aria-busy={state === "working" ? "true" : undefined}
            >
              {primaryLabel}
            </button>
            {state === "working" ? (
              <div className="ral-progress" role="progressbar" aria-label={stage === "cleaning" ? t.cleanTitle : t.scanTitle} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
                <span className="ral-progress-fill" style={{ width: `${Math.max(3, Math.min(100, progress))}%` }} />
              </div>
            ) : null}
            <p className="ss-quiet ral-privacy">{t.privacyLine}</p>
            <p className="ral-live" role="status" aria-live="polite">{hint ?? ""}</p>
            {errorText ? <p className="ral-error" role="alert">{errorText}</p> : null}
          </div>
          {stage === "empty" ? <p className="ss-quiet ral-output-intro">{t.outputIntro}</p> : null}
          {state === "working" ? (
            <p className="ss-quiet ral-busy">{stage === "cleaning" ? t.cleanTitle : t.scanTitle}</p>
          ) : null}
          {showLedger ? (
            <div className="ral-ledger">
              <h3 className="ral-ledger-head">{t.ledgerHead}</h3>
              {rows.length === 0 ? (
                <p className="ss-quiet ral-ledger-none">{t.ledgerNone}</p>
              ) : (
                <ol className="ral-rows">
                  {rows.slice(0, revealed).map((row, i) => (
                    <LedgerRowView key={row.id} row={row} index={i} struck={stage === "cleaned"} t={t} />
                  ))}
                </ol>
              )}
            </div>
          ) : null}
          {result ? (
            <div ref={resultRef}>
              <CleanResultView result={result} originalUrl={originalUrl} t={t} />
            </div>
          ) : null}
        </div>
        </div>
      </form>
    </section>
  );
}

function LedgerRowView({ row, index, struck, t }: { row: ScanRow; index: number; struck: boolean; t: Strings }) {
  const labelKey = ROW_LABEL[row.id] ?? row.id;
  const label = t[labelKey] ?? row.id;
  const container = t[row.containerKey] ?? "";
  return (
    <li className="ral-row" data-struck={struck ? "true" : undefined} style={{ "--i": index } as CSSProperties}>
      <div className="ral-row-head">
        <span className="ral-row-name">{label}</span>
        <span className="ss-quiet ral-row-where">{container}</span>
        {struck ? <span className="ral-row-tag">{t.removed}</span> : null}
      </div>
      {row.fields.length > 0 ? (
        <ul className="ral-row-fields">
          {row.fields.map((f, j) => (
            <li key={`${row.id}-${j}`} className="ral-field">
              <span className="ral-field-key">{f.key === "string" ? "" : f.key === "comment" ? "" : f.key}</span>
              {f.value ? <span className="ral-field-value">{f.value}</span> : null}
            </li>
          ))}
          {row.extra > 0 ? <li className="ral-field ral-field-more ss-quiet">{formatMessage(t.moreFields, { count: row.extra })}</li> : null}
        </ul>
      ) : null}
    </li>
  );
}

function CleanResultView({ result, originalUrl, t }: { result: CleanResult; originalUrl: string | null; t: Strings }) {
  const untouched = result.diff === 0;
  return (
    <div className="ral-result">
      <h3 className="ral-result-head">{t.resultHead}</h3>
      <div className="ral-compare">
        <figure className="ral-fig">
          <span className="ss-quiet ral-fig-tag">{t.before}</span>
          {originalUrl ? <img src={originalUrl} alt="" width={result.width} height={result.height} decoding="async" /> : null}
        </figure>
        <figure className="ral-fig ral-fig-after">
          <span className="ral-fig-tag ral-fig-tag-accent">{t.after}</span>
          <img src={result.url} alt="" width={result.width} height={result.height} decoding="async" />
        </figure>
      </div>
      <p className={`ral-diff${untouched ? " is-clean" : ""}`}>
        {untouched
          ? formatMessage(t.untouched, { changed: result.diff, total: result.total })
          : formatMessage(t.reencoded, { changed: result.diff, total: result.total })}
      </p>
      <div className="ral-download-row">
        <a
          className="ss-primary ral-download"
          data-tool-download={result.format}
          href={result.url}
          download={result.name}
          aria-label={formatMessage(t.downloadAria, { format: result.format === "png" ? "PNG" : "JPEG" })}
        >
          {t.downloadLabel}
        </a>
        <span className="ss-quiet ral-dl-meta">{formatMessage(t.figureCaption, { name: result.name, size: fmtBytes(result.size) })}</span>
      </div>
    </div>
  );
}

function dv32(b: Uint8Array): number {
  return ((b[0] ?? 0) << 24 | (b[1] ?? 0) << 16 | (b[2] ?? 0) << 8 | (b[3] ?? 0)) >>> 0;
}

function errorReasonCode(message: string): string {
  return message.replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || "unknown";
}

function messageFor(err: unknown, t: Strings): string {
  const code = err instanceof ToolError ? err.code : "";
  if (code === "unsupported_type") return t.errUnsupported;
  if (code === "decode_failed") return t.errDecode;
  if (code === "encode_failed") return t.errEncode;
  if (code === "heic_unreadable") return t.errHeic;
  return t.errGeneric;
}

function prefersReduced(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}
