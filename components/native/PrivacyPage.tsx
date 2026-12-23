import { LegalDoc } from "@/components/site/LegalDoc";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";

export default function PrivacyPage({ content }: { content: PageContent }) {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <LegalDoc content={content} />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
