import { ContactForm } from "@/components/site/ContactForm";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { paragraphs, rich } from "@/lib/rich-text";
import { uiStringsFor } from "@/lib/ui-strings";

// Contact: the form is where the eye lands (on a phone it comes before all
// guidance), the things worth writing about sit beside it, and the two prose
// sections follow in the order content lists them.
export default function ContactPage({ content }: { content: PageContent }) {
  const t = uiStringsFor("en");
  const itemsSection = content.sections.find((section) => (section.items?.length ?? 0) > 0);
  const proseSections = content.sections.filter((section) => section !== itemsSection);
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <div className="ss-container">
          <div className="page-top">
            <h1 className="home-h1">{content.h1}</h1>
            <p className="home-lede">{renderCopy(content.heroText)}</p>
          </div>
          <div className="contact-grid">
            <div className="contact-form-card">
              <h2>{t.contactFormTitle}</h2>
              <ContactForm strings={t} />
              {siteConfig.contactEmail ? (
                <p className="contact-form-email">
                  Prefer email? Write to{" "}
                  <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>.
                </p>
              ) : null}
            </div>
            {itemsSection && itemsSection.items ? (
              <aside className="contact-aside" aria-labelledby={itemsSection.id}>
                <h2 id={itemsSection.id}>{itemsSection.title}</h2>
                {itemsSection.body ? paragraphs(itemsSection.body) : null}
                <ul className="contact-items">
                  {itemsSection.items.map((item) => (
                    <li className="contact-item" key={item.title}>
                      <h3>{item.title}</h3>
                      <p>{rich(item.body)}</p>
                    </li>
                  ))}
                </ul>
              </aside>
            ) : null}
          </div>
          {proseSections.map((section) => (
            <section key={section.id} className="home-section doc-section" aria-labelledby={section.id}>
              <h2 id={section.id}>{section.title}</h2>
              {paragraphs(section.body)}
            </section>
          ))}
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
