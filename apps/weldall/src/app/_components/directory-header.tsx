"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Heading } from "@astryxdesign/core/Heading";
import type { CliLogoUrls } from "@/server/branding";
import { ThemeLogo } from "./theme-logo";
import { WeldallLogo, WeldallMark } from "./weldall-logo";

export const MAIN_CONTENT_ID = "main-content";

/** The id the list's heading and its table both point at, so one name covers the region and the table. */
export const DIRECTORY_TITLE_ID = "directory-table-title";

/**
 * The opening every directory list shares: one level-1 heading naming the region, the qualifier
 * that says what the list holds under that heading, then the list itself. The order is the
 * component's, so no page can put the qualifier above the heading it belongs to.
 */
export function DirectoryListHeader({
  children,
  qualifier,
  title,
}: {
  children: React.ReactNode;
  qualifier: string;
  title: string;
}) {
  return (
    <section className="directory-table-layout" aria-labelledby={DIRECTORY_TITLE_ID}>
      <Heading id={DIRECTORY_TITLE_ID} level={1}>
        {title}
      </Heading>
      <p className="skill-detail-muted">{qualifier}</p>
      {children}
    </section>
  );
}

/**
 * Every public page renders its <main> directly after the header, so the header
 * gives that landmark the skip link's id and a focus stop the pages do not set.
 */
export function prepareMainContent(header: Element | null) {
  const main = header?.nextElementSibling as HTMLElement | null;
  if (!main || main.tagName !== "MAIN") return;
  main.id = MAIN_CONTENT_ID;
  main.tabIndex = -1;
}

/**
 * Connectors is the one browse destination with no capability gate, so the header carries it and
 * every page that renders the header reaches it. The gated entries stay in the account menu.
 */
function ConnectorsNavLink() {
  const pathname = usePathname();
  const isActive = pathname === "/connectors" || pathname.startsWith("/connectors/");

  return (
    <div className="directory-nav">
      <a
        className="directory-nav-item"
        href="/connectors"
        aria-current={isActive ? "page" : undefined}
        aria-label="Connectors"
        title="Connectors"
      >
        <ConnectorsIcon />
        <span>Connectors</span>
      </a>
    </div>
  );
}

function ConnectorsIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 3v4M15 3v4" />
      <path d="M6 7h12v4a6 6 0 0 1-12 0z" />
      <path d="M12 17v4" />
    </svg>
  );
}

export function DirectoryHeader({
  children,
  logoUrls,
}: {
  children: React.ReactNode;
  logoUrls: CliLogoUrls;
}) {
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => prepareMainContent(headerRef.current), []);

  return (
    <>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:border focus:border-[var(--color-border)] focus:bg-[var(--color-background-surface)] focus:px-4 focus:py-2 focus:text-[var(--color-text-primary)]"
        href={`#${MAIN_CONTENT_ID}`}
      >
        Skip to content
      </a>
      <header className="directory-header" ref={headerRef}>
        <a
          className="directory-brand"
          data-fallback={logoUrls.light ? undefined : ""}
          href="/"
          aria-label="Skill directory home"
        >
          {logoUrls.light ? (
            <ThemeLogo
              lightUrl={logoUrls.light}
              darkUrl={logoUrls.dark}
              alt="Company logo"
              width={958}
              height={245}
            />
          ) : (
            <>
              <span className="directory-brand-full">
                <WeldallLogo />
              </span>
              <span className="directory-brand-mark">
                <WeldallMark />
              </span>
            </>
          )}
        </a>
        <div className="directory-header-actions">
          <ConnectorsNavLink />
          {children}
        </div>
      </header>
    </>
  );
}
