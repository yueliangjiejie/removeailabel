import { LegalDoc } from "@/components/site/LegalDoc";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";

// The cookie policy carries its own last-updated date, taken from the page's
// schema.dateModified and stated once beside the opening.
export default function CookiesPage({ content }: { content: PageContent }) {
  const updated =
    typeof content.schema?.dateModified === "string" ? content.schema.dateModified : undefined;
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <LegalDoc content={content} updated={updated} />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
