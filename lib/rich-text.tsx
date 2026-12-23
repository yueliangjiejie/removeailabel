import Link from "next/link";
import type { ReactNode } from "react";

// Copy strings carry markdown links and **bold**; copy renders through these
// helpers, never as raw text. Internal hrefs (starting with "/") become
// next Links, external hrefs plain anchors.
export function rich(text: string): ReactNode {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const label = link[1];
      const href = link[2];
      return href.startsWith("/") ? (
        <Link key={i} href={href}>
          {label}
        </Link>
      ) : (
        <a key={i} href={href}>
          {label}
        </a>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

// A body string becomes its paragraphs (blank line separated).
export function paragraphs(text: string): ReactNode {
  return text
    .split(/\n\n+/)
    .map((p, i) => (
      <p key={i}>{rich(p)}</p>
    ));
}
