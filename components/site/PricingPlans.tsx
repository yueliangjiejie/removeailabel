"use client";

import Link from "next/link";
import { useState } from "react";

import type { PageSection } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";

type Strings = ReturnType<typeof uiStringsFor>;
type PlanItem = NonNullable<PageSection["items"]>[number];

// An approved item title ("Pro — $4.99 for your first month, then $9/mo")
// splits into the plan name, the big price figure, a unit and the trailing
// words, so every price is typeset once, exactly as checkout charges it.
function splitTitle(title: string) {
  const dash = title.split(" — ");
  const name = (dash[0] ?? title).trim();
  const remainder = dash.slice(1).join(" — ");
  const priceMatch = /\$[\d.]+/.exec(remainder);
  const price = priceMatch ? priceMatch[0] : remainder;
  let after = remainder.slice(price.length);
  let unit = "";
  if (after.startsWith("/mo")) {
    unit = "/mo";
    after = after.slice(3);
  }
  return { name, price, unit, after: after.trim() };
}

function splitAfter(after: string) {
  const parts = after.split(", then ");
  if (parts.length === 2) {
    const thenLine = "then " + parts[1];
    const strikeMatch = /\$[\d.]+\/mo/.exec(thenLine);
    return {
      lines: parts[0] ? [parts[0]] : [],
      thenLine,
      strike: strikeMatch ? strikeMatch[0] : null,
    };
  }
  return { lines: after ? [after] : [], thenLine: null, strike: null };
}

function billedLine(body: string): string | null {
  const match = /(Billed \$[\d.]+ yearly\.?)$/.exec(body.trim());
  return match ? match[1] : null;
}

// "Lead sentence. a, b, c." or "lead: a, b, c" becomes a lead plus a feature
// list; anything else stays one line. Words are never dropped or reworded.
function leadAndFeatures(body: string): { lead: string; features: string[] } | null {
  const colon = body.split(": ");
  if (colon.length === 2) {
    return { lead: colon[0] + ":", features: colon[1].split(", ") };
  }
  const sentences = body.split(". ");
  if (sentences.length === 2) {
    return { lead: sentences[0] + ".", features: sentences[1].replace(/\.$/, "").split(", ") };
  }
  return null;
}

function PlanState({ item, hidden }: { item: PlanItem; hidden: boolean }) {
  const { name, price, unit, after } = splitTitle(item.title);
  const { lines, thenLine, strike } = splitAfter(after);
  const billed = billedLine(item.body);
  const rest = billed ? item.body.slice(0, item.body.length - billed.length).trim() : item.body;
  const leadFeatures = leadAndFeatures(rest);
  return (
    <div className="plan-state" hidden={hidden || undefined}>
      <h3 className="plan-name">{name}</h3>
      <div className="plan-price-row">
        <span className="plan-price">{price}</span>
        {unit ? <span className="plan-unit">{unit}</span> : null}
        {strike ? <s className="plan-strike">{strike}</s> : null}
      </div>
      {lines.map((line) => (
        <p className="plan-then" key={line}>
          {line}
        </p>
      ))}
      {thenLine ? <p className="plan-then">{thenLine}</p> : null}
      {billed ? <p className="plan-billed">{billed}</p> : null}
      {leadFeatures ? (
        <>
          <p className="plan-lead">{leadFeatures.lead}</p>
          <ul className="plan-features">
            {leadFeatures.features.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="plan-lead">{rest}</p>
      )}
    </div>
  );
}

function planName(title: string): string {
  return title.split(" — ")[0] ?? title;
}

export function PricingPlans({ items, strings: t }: { items: PlanItem[]; strings: Strings }) {
  const [billing, setBilling] = useState<"month" | "year">("month");
  const free = items.find((item) => planName(item.title) === "Free");
  const proMonthly = items.find((item) => planName(item.title) === "Pro");
  const proYearly = items.find((item) => planName(item.title) === "Pro yearly");
  const studioMonthly = items.find((item) => planName(item.title) === "Studio");
  const studioYearly = items.find((item) => planName(item.title) === "Studio yearly");
  if (!free || !proMonthly || !proYearly || !studioMonthly || !studioYearly) return null;
  const monthly = billing === "month";
  return (
    <>
      <div className="price-toggle" role="group" aria-label={t.billingLabel}>
        <button type="button" aria-pressed={monthly} onClick={() => setBilling("month")}>
          {t.periodMonthly}
        </button>
        <button type="button" aria-pressed={!monthly} onClick={() => setBilling("year")}>
          {t.periodAnnual}
        </button>
        <span className="price-toggle-note">{t.saveNote.replace("{amount}", "17%")}</span>
      </div>
      <div className="plans-row">
        <article className="plan-card">
          <PlanState item={free} hidden={false} />
          <Link className="btn-accent plan-cta" href="/">
            {t.openFreeTool}
          </Link>
        </article>
        <article className="plan-card plan-card-featured">
          <p className="plan-badge">{t.mostPopular}</p>
          <PlanState item={proMonthly} hidden={!monthly} />
          <PlanState item={proYearly} hidden={monthly} />
          <p className="plan-pending">{t.checkoutPending}</p>
        </article>
        <article className="plan-card">
          <PlanState item={studioMonthly} hidden={!monthly} />
          <PlanState item={studioYearly} hidden={monthly} />
          <p className="plan-pending">{t.checkoutPending}</p>
        </article>
      </div>
    </>
  );
}
