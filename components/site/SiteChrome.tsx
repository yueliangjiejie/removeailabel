"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SiteEvents } from "@/components/SiteEvents";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

function normPath(p: string | null | undefined): string {
  const s = (p ?? "/").replace(/\/+$/, "");
  return s === "" ? "/" : s;
}

export type SiteHeaderProps = {
  config: SiteConfig;
  /** Optional override for static or test rendering; live pages get the
   * current path from usePathname, so aria-current needs no prop. */
  currentPath?: string;
};

export function SiteHeader({ config, currentPath }: SiteHeaderProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const here = normPath(currentPath ?? pathname);
  const t = uiStringsFor(config.language);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isCurrent = (href: string) => here === normPath(href);

  const navLink = (item: { label: string; href: string }, cls: string) => (
    <Link
      key={item.href}
      href={item.href}
      className={cls + (isCurrent(item.href) ? " is-current" : "")}
      aria-current={isCurrent(item.href) ? "page" : undefined}
      onClick={() => setOpen(false)}
    >
      {item.label}
    </Link>
  );

  return (
    <>
      <a className="skip-link" href="#main">
        {t.skipToContent}
      </a>
      <header className="site-header">
        <div className="ss-container site-header-row">
          <Link className="site-brand" href="/" aria-label={`${config.brandName} — home`}>
            {config.brandLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="brand-logo" src={config.brandLogo} alt="" width={24} height={24} />
            ) : null}
            <span>{config.brandName}</span>
          </Link>
          <nav className="site-nav" aria-label={t.navAria}>
            {config.nav.map((item) => navLink(item, "site-nav-link"))}
          </nav>
          <div className="site-header-end">
            <Link className="btn-accent site-cta" href="/#tool">
              {t.headerCta}
            </Link>
            <button
              type="button"
              className="menu-btn"
              aria-expanded={open}
              aria-controls="site-menu"
              onClick={() => setOpen((v) => !v)}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                {open ? (
                  <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                )}
              </svg>
              <span className="ral-sr-only">{open ? t.closeMenu : t.openMenu}</span>
            </button>
          </div>
        </div>
        <div id="site-menu" className={"site-menu-panel" + (open ? " is-open" : "")} hidden={!open}>
          {config.nav.map((item) => navLink(item, "site-menu-link"))}
        </div>
      </header>
    </>
  );
}

export type SiteFooterProps = { config: SiteConfig };

export function SiteFooter({ config }: SiteFooterProps) {
  const t = uiStringsFor(config.language);
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="ss-container footer-cols">
        <div className="footer-id">
          {config.brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="brand-logo" src={config.brandLogo} alt="" width={22} height={22} />
          ) : null}
          <span className="footer-brand-name">{config.brandName}</span>
        </div>
        {(config.footerGroups ?? []).map((group) => (
          <nav key={group.title} className="footer-group" aria-label={group.title}>
            <h3 className="footer-h">{group.title}</h3>
            <ul>
              {group.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="ss-container footer-note">
        {config.contactEmail ? (
          <p className="footer-email">
            <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
          </p>
        ) : null}
        {config.footerNote ? <p>{config.footerNote}</p> : null}
        <p className="footer-copyright">{t.copyright.replace("{year}", String(year))}</p>
      </div>
      <SiteEvents />
    </footer>
  );
}
