"use client";

import { useEffect, useRef } from "react";
import type { CliLogoUrls } from "@/server/branding";
import { ThemeLogo } from "./theme-logo";
import { WeldallLogo, WeldallMark } from "./weldall-logo";

export const MAIN_CONTENT_ID = "main-content";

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
        <div className="directory-header-actions">{children}</div>
      </header>
    </>
  );
}
