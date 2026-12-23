import type { PageContent } from "@/lib/content";
import { paragraphs } from "@/lib/rich-text";
import { uiStringsFor } from "@/lib/ui-strings";

// The legal pages (privacy, terms, cookies, refund) share one reading layout:
// an opening that names the document, then the approved sections in the
// order content lists them. The words come from content/<page>.json verbatim;
// this component adds none.
export function LegalDoc({ content, updated }: { content: PageContent; updated?: string }) {
  const t = uiStringsFor("en");
  return (
    <>
      <div className="ss-container doc-main">
        <div className="doc-opening">
          <h1 className="home-h1 doc-h1">{content.h1}</h1>
          {content.heroText ? <p className="home-lede">{content.heroText}</p> : null}
          {updated ? (
            <p className="doc-updated">
              {t.lastUpdated}{" "}
              <time dateTime={updated}>{updated}</time>
            </p>
          ) : null}
        </div>
        {content.sections.map((s) => (
          <section key={s.id} className="home-section doc-section" aria-labelledby={s.id}>
            <h2 id={s.id}>{s.title}</h2>
            {paragraphs(s.body)}
          </section>
        ))}
      </div>
      </>
  );
}
