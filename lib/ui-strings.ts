// The site's own words — every label, state, error and chrome word the site's
// code writes for a visitor, by key. Pages pass uiStringsFor(language) into
// client tools as props; a client component never imports lib/site-config.

export type UiStrings = { readonly [key: string]: string };

const en: UiStrings = {
  // Chrome
  skipToContent: "Skip to content",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  navAria: "Primary",
  headerCta: "Clean a photo",
  copyright: "© {year} Removeailabel",
  brandLine: "Remove AI labels in your browser",

  // Tool: inputs
  benchTitle: "The AI label remover bench",
  chooseLabel: "Choose a photo (PNG or JPEG)",
  chooseFile: "Choose file",
  chooseOther: "Choose a different file",
  dropHere: "or drop it here",
  dropOver: "Drop to scan",
  formatLabel: "Output format",
  formatPng: "PNG",
  formatJpeg: "JPEG (quality 0.92)",

  // Tool: the one primary action
  primaryIdle: "Remove AI label and rebuild image",
  primaryScan: "Scanning…",
  primaryClean: "Cleaning…",
  primaryRetry: "Try again",
  needFile: "Choose a photo first — the scan runs as soon as a file is in.",
  privacyLine: "Runs in your browser. Nothing uploaded. Free, no sign-up.",

  // Tool: output region
  outputRegion: "Bench output — the Remove AI label action, the scan list, the pixel-untouched confirmation and the cleaned file",
  outputIntro: "Choose a photo to see the metadata fields it carries and get a clean copy.",
  scanTitle: "Reading the file's metadata fields…",
  cleanTitle: "Rebuilding the image without the found fields…",
  ledgerHead: "Fields found in this file",
  ledgerNone: "No removable metadata fields in this file — the rebuilt copy will be identical to the input.",
  removed: "removed",
  moreFields: "+{count} more",
  tableChecked: "Checked",

  // Tool: ledger rows (id → label)
  rowC2pa: "Content Credentials (C2PA)",
  rowXmp: "XMP metadata",
  rowExif: "EXIF",
  rowGen: "AI generator strings",
  rowPngText: "PNG text chunks",
  rowComment: "JPEG comment",
  rowPhotoshop: "Photoshop metadata",

  // Tool: where each row was found
  containerC2pa: "JUMBF box (APP11)",
  containerCabx: "caBX chunk",
  containerXmp: "XMP packet (APP1)",
  containerExif: "EXIF segment (APP1)",
  containerExifChunk: "eXIf chunk",
  containerGen: "anywhere in the file",
  containerPngText: "PNG chunk",
  containerComment: "COM segment",
  containerPhotoshop: "APP13 segment",

  // Tool: field names found inside a row
  fieldExifMake: "Make",
  fieldExifModel: "Model",
  fieldExifSoftware: "Software",
  fieldExifDateTime: "DateTime",
  fieldExifCopyright: "Copyright",
  fieldExifUserComment: "UserComment",
  fieldExifGps: "GPS IFD",
  fieldC2paManifest: "JUMBF manifest store",
  fieldC2paValue: "C2PA content credentials",
  fieldXmpAttrs: "XMP properties",
  fieldCompressed: "compressed text record",
  fieldTextRecord: "text record",

  // Tool: result
  resultHead: "Clean copy ready",
  before: "Before",
  after: "After",
  downloadLabel: "Download cleaned image",
  downloadAria: "Download the cleaned image as {format}",
  untouched: "Pixels untouched: {changed} of {total} byte values differ — the rebuilt file is the same picture.",
  reencoded: "JPEG rebuild: {changed} of {total} byte values shifted by compression (quality 0.92) — no visible change.",
  figureCaption: "{name}, {size}",
  removedCount: "{count} field groups struck from the file",

  // Tool: errors (each renders beside the control that caused it)
  errUnsupported: "That file type can't be read here. Use a PNG or a JPG.",
  errDecode: "The image could not be decoded. Try exporting it again as JPG or PNG.",
  errEncode: "The cleaned copy could not be encoded. Try the other output format.",
  errGeneric: "Something went wrong while cleaning. Your file is untouched — press Try again.",
  errHeic: "This browser can't read HEIC files. Export the photo as JPG or PNG, then clean that file.",
  retry: "Try again",

  // Contact form
  contactEmail: "Your email",
  contactEmailPlaceholder: "you@example.com",
  contactMessage: "Message",
  contactMessagePlaceholder: "What do you need, and on which page?",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactOk: "Stored. We read every message and reply within two working days.",
  contactErr: "The message could not be stored. Try again in a moment.",
  contactInvalid: "Add your email and a short message first.",
  contactEmailInvalid: "Add a valid email so we can reply.",
  contactMessageInvalid: "Write a few words about what you need.",

  // Pricing / paid controls
  periodMonthly: "Monthly",
  periodAnnual: "Annual",
  saveNote: "Save {amount}",
  perMonth: "/month",
  perYear: "/year",
  billedYearly: "then {price} billed yearly",
  mostPopular: "Most picked",
  openFreeTool: "Open the free tool",
  checkoutPending: "Paid plans open soon — nothing to buy today",
  lastUpdated: "Last updated",
  contactFormTitle: "Write to the operator",
  billingLabel: "Billing period",
};

const strings: Record<string, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  return strings[language] ?? en;
}

/** Fill a "{name}" template from the strings table with real values. */
export function formatMessage(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole,
  );
}
