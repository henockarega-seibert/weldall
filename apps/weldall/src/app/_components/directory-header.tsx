"use client";

import { useEffect, useRef, useState, type ReactNode, type SVGProps } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { MobileNav } from "@astryxdesign/core/MobileNav";
import type { CliLogoUrls } from "@/server/branding";
import { ThemeLogo } from "./theme-logo";
import { WeldallLogo, WeldallMark } from "./weldall-logo";

export const MAIN_CONTENT_ID = "main-content";

/**
 * What a `<main>` needs to be the skip link's target: the id the link points at, and the focus
 * stop the link needs because a landmark on its own takes no focus.
 */
export const mainContentProps = { id: MAIN_CONTENT_ID, tabIndex: -1 } as const;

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
 * Every public page renders its <main> after the header, and the drawer's <dialog> renders between
 * the two, so the walk steps over the siblings until it meets the landmark. The pages do not set
 * the id or the focus stop themselves.
 */
export function prepareMainContent(header: Element | null) {
  for (
    let sibling = header?.nextElementSibling ?? null;
    sibling;
    sibling = sibling.nextElementSibling
  ) {
    if (sibling.tagName !== "MAIN") continue;
    const main = sibling as HTMLElement;
    main.id = MAIN_CONTENT_ID;
    main.tabIndex = -1;
    return;
  }
}

type SectionKey =
  "skills" | "agents" | "apps" | "resources" | "scopes" | "statistics" | "administration";

export type BrowseFlags = {
  canViewStatistics: boolean;
  isAdmin: boolean;
  showAgents?: boolean;
  showApps?: boolean;
};

type BrowseEntry = { href: string; icon: ReactNode; label: string; section: SectionKey };

function getActiveSection(pathname: string): SectionKey | null {
  if (pathname === "/skills" || pathname.startsWith("/skills/") || pathname.startsWith("/skill/")) {
    return "skills";
  }
  if (pathname === "/agents" || pathname.startsWith("/agents/") || pathname.startsWith("/agent/"))
    return "agents";
  if (pathname === "/apps" || pathname.startsWith("/apps/") || pathname.startsWith("/app/"))
    return "apps";
  if (pathname === "/resources" || pathname.startsWith("/resources/")) return "resources";
  if (pathname === "/scopes" || pathname.startsWith("/scopes/")) return "scopes";
  if (pathname === "/statistics" || pathname.startsWith("/statistics/")) return "statistics";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "administration";
  return null;
}

function browseEntries({
  canViewStatistics,
  isAdmin,
  showAgents = false,
  showApps = false,
}: BrowseFlags): BrowseEntry[] {
  const entries: BrowseEntry[] = [
    { href: "/skills", icon: <SkillIcon />, label: "Skills", section: "skills" },
  ];
  if (showAgents)
    entries.push({ href: "/agents", icon: <AgentIcon />, label: "Agents", section: "agents" });
  if (showApps) entries.push({ href: "/apps", icon: <AppIcon />, label: "Apps", section: "apps" });
  entries.push(
    { href: "/resources", icon: <ResourceIcon />, label: "Resources", section: "resources" },
    { href: "/scopes", icon: <ScopeIcon />, label: "Scopes", section: "scopes" },
  );
  if (canViewStatistics)
    entries.push({
      href: "/statistics",
      icon: <StatisticsIcon />,
      label: "Statistics",
      section: "statistics",
    });
  if (isAdmin)
    entries.push({
      href: "/admin",
      icon: <AdministrationIcon />,
      label: "Administration",
      section: "administration",
    });
  return entries;
}

/**
 * The browse destinations, listed once. Above the mobile breakpoint they are the header's pill
 * nav; below it the header's drawer renders the same list as full rows, so a phone keeps every
 * destination the desktop nav offers.
 */
export function BrowseNav({
  variant = "desktop",
  ...flags
}: BrowseFlags & { variant?: "desktop" | "drawer" }) {
  const pathname = usePathname();
  const activeSection = getActiveSection(pathname);
  const links = browseEntries(flags).map(({ href, icon, label, section }) =>
    variant === "drawer" ? (
      <DrawerNavLink
        key={href}
        href={href}
        icon={icon}
        isActive={activeSection === section}
        label={label}
      />
    ) : (
      <DirectoryNavLink
        key={href}
        href={href}
        icon={icon}
        isActive={activeSection === section}
        label={label}
      />
    ),
  );

  if (variant === "drawer") return <>{links}</>;

  return (
    <nav className="directory-nav max-md:hidden" aria-label="Browse">
      {links}
    </nav>
  );
}

function DirectoryNavLink({
  href,
  label,
  icon,
  isActive,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  isActive: boolean;
}) {
  return (
    <a
      href={href}
      className="directory-nav-item"
      aria-current={isActive ? "page" : undefined}
      aria-label={label}
      title={label}
    >
      {icon}
      <span>{label}</span>
    </a>
  );
}

/**
 * One row of the mobile drawer. It reuses the nav item for the icon size and the current-page
 * state, and keeps the label on screen: the icon-only shrink is a rule of the desktop header,
 * which the drawer never shows.
 */
export function DrawerNavLink({
  href,
  icon,
  isActive,
  label,
}: {
  href: string;
  icon: ReactNode;
  isActive: boolean;
  label: string;
}) {
  return (
    <a
      className="directory-nav-item h-11 w-auto justify-start rounded-md px-3"
      href={href}
      aria-current={isActive ? "page" : undefined}
    >
      {icon}
      <span className="inline">{label}</span>
    </a>
  );
}

/**
 * The header's own destinations: the ones no capability gates, so every page that renders the
 * header reaches them. Connectors lists the services this deployment added; the install guide is
 * the one next action a first-time visitor needs before a skill means anything. The gated
 * destinations stay in the account menu.
 */
function HeaderNav({ variant = "desktop" }: { variant?: "desktop" | "drawer" }) {
  const pathname = usePathname();
  const links = [
    { href: "/connectors", icon: <ConnectorsIcon />, label: "Connectors" },
    { href: "/install", icon: <InstallIcon />, label: "Install the CLI" },
  ].map(({ href, icon, label }) => {
    const isActive = pathname === href || pathname.startsWith(`${href}/`);
    return variant === "drawer" ? (
      <DrawerNavLink key={href} href={href} icon={icon} isActive={isActive} label={label} />
    ) : (
      <DirectoryNavLink key={href} href={href} icon={icon} isActive={isActive} label={label} />
    );
  });

  if (variant === "drawer") return <>{links}</>;

  return <div className="directory-nav max-md:hidden">{links}</div>;
}

export type IconProps = SVGProps<SVGSVGElement>;

export function IconBase(props: IconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    />
  );
}

function ConnectorsIcon() {
  return (
    <IconBase>
      <path d="M9 3v4M15 3v4" />
      <path d="M6 7h12v4a6 6 0 0 1-12 0z" />
      <path d="M12 17v4" />
    </IconBase>
  );
}

function InstallIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4v10" />
      <path d="m8 11 4 4 4-4" />
      <path d="M5 19h14" />
    </IconBase>
  );
}

function MenuIcon() {
  return (
    <IconBase className="size-5">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </IconBase>
  );
}

function ResourceIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="7" cy="7" r="3" />
      <circle cx="17" cy="17" r="3" />
      <path d="m9 9 6 6M14 6h4v4M6 14v4h4" />
    </IconBase>
  );
}

function SkillIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 3h11a3 3 0 0 1 3 3v15H8a3 3 0 0 1-3-3z" />
      <path d="M8 7h8M8 11h8M8 15h5" />
    </IconBase>
  );
}

export function ScopeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 5h14v5H5z" />
      <path d="M5 14h14v5H5z" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </IconBase>
  );
}

function AgentIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v3" />
      <path d="M6 6h12v9H6z" />
      <path d="M9.5 10h.01M14.5 10h.01" />
      <path d="M4 19c1.5-2 4.5-3 8-3s6.5 1 8 3" />
    </IconBase>
  );
}

function AppIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5h16v14H4z" />
      <path d="M4 9h16" />
      <path d="M7 7h.01M10 7h.01" />
    </IconBase>
  );
}

function StatisticsIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 20h16" />
      <path d="M7 16v-5M12 16V6M17 16v-8" />
    </IconBase>
  );
}

function AdministrationIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 21v-8h6v8M14 21V3h6v18" />
      <path d="M2 21h20M16.5 7h1M16.5 11h1M16.5 15h1" />
    </IconBase>
  );
}

export function DirectoryHeader({
  browse,
  children,
  logoUrls,
}: {
  /** The capability flags the drawer's browse rows need; absent on pages with no browse nav. */
  browse?: BrowseFlags | undefined;
  children: React.ReactNode;
  logoUrls: CliLogoUrls;
}) {
  const headerRef = useRef<HTMLElement>(null);
  const [isNavOpen, setIsNavOpen] = useState(false);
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
          <div className="md:hidden">
            <Button
              aria-expanded={isNavOpen}
              aria-haspopup="dialog"
              icon={<MenuIcon />}
              isIconOnly
              label="Open navigation"
              onClick={() => setIsNavOpen(true)}
              variant="ghost"
            />
          </div>
          <HeaderNav />
          {children}
        </div>
      </header>
      <MobileNav label="Navigation" isOpen={isNavOpen} onOpenChange={setIsNavOpen}>
        <div className="flex flex-col gap-1">
          <HeaderNav variant="drawer" />
          {browse ? <BrowseNav variant="drawer" {...browse} /> : null}
        </div>
      </MobileNav>
    </>
  );
}
