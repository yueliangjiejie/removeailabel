import type { ReactNode } from "react";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import LabelRemover from "./LabelRemover";

// The home page: the tool bench is the first screen; the approved copy's
// sections follow it in content order and end back at the bench.

function rich(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let i = 0;
  let m = re.exec(text);
  while (m !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(<strong key={`${keyBase}-s${i}`}>{m[1]}</strong>);
    } else {
      out.push(
        <a key={`${keyBase}-a${i}`} href={m[3]}>
          {m[2]}
        </a>
      );
    }
    last = m.index + m[0].length;
    i += 1;
    m = re.exec(text);
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function paragraphs(text: string, keyBase: string): ReactNode[] {
  return text
    .split(/\n{2,}/)
    .map((p, i) => <p key={`${keyBase}-p${i}`}>{rich(p, `${keyBase}-p${i}`)}</p>);
}

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <div id="tool" className="ss-container home-top">
          <h1 className="home-h1">{content.h1}</h1>
          <LabelRemover strings={t} />
        </div>
        <div className="ss-container home-body">
          <p className="home-lede">{renderCopy(content.heroText)}</p>
          {content.sections.map((s) => (
            <section key={s.id} id={s.id} className="home-section">
              <h2>{s.title}</h2>
              {paragraphs(s.body, s.id)}
              {s.table ? (
                <div className="home-band">
                  <div className="ral-table-wrap">
                    <table className="ral-table">
                      {s.table.caption ? <caption>{s.table.caption}</caption> : null}
                      <thead>
                        <tr>
                          {s.table.columns.map((c) => (
                            <th key={c} scope="col">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.table.rows.map((r, ri) => (
                          <tr key={`${s.id}-row${ri}`}>
                            {r.cells.map((cell, ci) =>
                              ci === 0 ? (
                                <th key={`h${ci}`} scope="row">
                                  {cell}
                                </th>
                              ) : (
                                <td key={`c${ci}`}>{rich(cell, `${s.id}-r${ri}c${ci}`)}</td>
                              )
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {s.table.lastCheckedAt ? (
                    <p className="ral-table-note">
                      {t.tableChecked}{" "}
                      <time dateTime={s.table.lastCheckedAt}>{formatDate(s.table.lastCheckedAt)}</time>
                    </p>
                  ) : null}
                </div>
              ) : null}
              {s.steps ? (
                <ol className="ral-steps">
                  {s.steps.map((st, si) => (
                    <li key={`${s.id}-s${si}`}>
                      <div>
                        <h3>{st.title}</h3>
                        <p>{rich(st.body, `${s.id}-s${si}`)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
              {s.items ? (
                <div className="ral-cards">
                  {s.items.map((it, ii) => (
                    <div key={`${s.id}-i${ii}`} className="ral-card">
                      <h3>{it.title}</h3>
                      <p>{rich(it.body, `${s.id}-i${ii}`)}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              {s.id === "faq" && content.faq ? (
                <div className="ral-faq">
                  {content.faq.map((q, qi) => (
                    <details key={`q${qi}`} name="home-faq">
                      <summary>{q.question}</summary>
                      <p>{rich(q.answer, `q${qi}`)}</p>
                    </details>
                  ))}
                </div>
              ) : null}
              {s.id === "clean-your-photo" && content.ctas.length > 0 ? (
                <div className="ral-closing-actions">
                  {content.ctas.map((cta) =>
                    cta.primary ? (
                      <a key={cta.href} className="btn-accent ral-cta" href="#tool">
                        {cta.label}
                      </a>
                    ) : (
                      <a key={cta.href} className="ral-cta-quiet" href={cta.href}>
                        {cta.label}
                      </a>
                    )
                  )}
                </div>
              ) : null}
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
