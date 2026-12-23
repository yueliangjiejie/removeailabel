import { PricingPlans } from "@/components/site/PricingPlans";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { paragraphs, rich } from "@/lib/rich-text";
import { uiStringsFor } from "@/lib/ui-strings";

// Pricing: the prices first (a billing toggle over three plan cards), then
// the Pro/Studio comparison, the payment arrangement and billing questions.
// The sections render in the order content lists them.
export default function PricingPage({ content }: { content: PageContent }) {
  const t = uiStringsFor(siteConfig.language);
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <div className="ss-container">
          <div className="page-top">
            <h1 className="home-h1">{content.h1}</h1>
            <p className="home-lede">{renderCopy(content.heroText)}</p>
          </div>
          {content.sections.map((section) => {
            if (section.id === "plans") {
              return (
                <section key={section.id} className="home-section pricing-plans" aria-labelledby={section.id}>
                  <h2 id={section.id}>{section.title}</h2>
                  {paragraphs(section.body)}
                  <PricingPlans items={section.items ?? []} strings={t} />
                </section>
              );
            }
            if (section.table) {
              const table = section.table;
              return (
                <section key={section.id} className="home-section" aria-labelledby={section.id}>
                  <h2 id={section.id}>{section.title}</h2>
                  {paragraphs(section.body)}
                  {section.items && section.items.length > 0 ? (
                    <div className="ral-cards">
                      {section.items.map((item) => (
                        <div className="ral-card" key={item.title}>
                          <h3>{item.title}</h3>
                          <p>{rich(item.body)}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="home-band">
                    <div className="ral-table-wrap">
                      <table className="ral-table">
                        <caption>{table.caption}</caption>
                        <thead>
                          <tr>
                            {table.columns.map((column, index) => (
                              <th key={column} scope="col" className={index === 1 ? "col-featured" : undefined}>
                                {column}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row) => (
                            <tr key={row.cells[0]}>
                              {row.cells.map((cell, index) =>
                                index === 0 ? (
                                  <th key={index} scope="row">
                                    {cell}
                                  </th>
                                ) : (
                                  <td key={index} className={index === 1 ? "col-featured" : undefined}>
                                    {cell}
                                  </td>
                                ),
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>
              );
            }
            if (section.id === "faq") {
              return (
                <section key={section.id} className="home-section" aria-labelledby={section.id}>
                  <h2 id={section.id}>{section.title}</h2>
                  {paragraphs(section.body)}
                  <div className="ral-faq">
                    {(content.faq ?? []).map((entry) => (
                      <details key={entry.question}>
                        <summary>{entry.question}</summary>
                        <p>{rich(entry.answer)}</p>
                      </details>
                    ))}
                  </div>
                </section>
              );
            }
            return (
              <section key={section.id} className="home-section doc-section" aria-labelledby={section.id}>
                <h2 id={section.id}>{section.title}</h2>
                {paragraphs(section.body)}
              </section>
            );
          })}
        </div>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
