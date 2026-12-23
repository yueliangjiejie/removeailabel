import { siteOrigin } from "@/lib/site-config";

// Structured data from the page's approved copy. The copy agent's placeholder
// host (https://site.example/) is rewritten to this site's own origin, so the
// emitted URLs are the ones the deployed site actually answers.
export function JsonLd({ schema }: { schema: Record<string, unknown> | undefined }) {
  if (!schema) return null;
  const json = JSON.stringify(schema).replaceAll("https://site.example/", siteOrigin());
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
