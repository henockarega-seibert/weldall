"use client";

import { useEffect, useState, type ReactNode, type SVGProps } from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import {
  SideNav,
  SideNavCollapseButton,
  SideNavItem,
  SideNavSection,
  useSideNavCollapse,
} from "@astryxdesign/core/SideNav";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { authClient } from "@/lib/auth-client";
import { useThemeMode } from "../providers";
import { queueOperationSuccess, useOperationToast } from "./use-operation-toast";
import { WeldallLogo, WeldallMark } from "./weldall-logo";

type NavEntry = { label: string; href: string; icon: (props: IconProps) => ReactNode };

const navGroups: { title: string; items: NavEntry[] }[] = [
  {
    // The order of the access chain on /admin: the scopes and resources an assignment grants, then
    // the provider that reads groups, then the group assignment that needs it, then the person-level
    // assignment, then the policies a group can carry.
    title: "Access",
    items: [
      { label: "Resources", href: "/admin/resources", icon: ResourceIcon },
      { label: "Scopes", href: "/admin/scopes", icon: ScopeIcon },
      { label: "Group providers", href: "/admin/group-providers", icon: GroupIcon },
      { label: "Group assignments", href: "/admin/group-assignments", icon: AssignmentIcon },
      { label: "Scope assignments", href: "/admin/assignments", icon: AssignmentIcon },
      { label: "Client policies", href: "/admin/client-policies", icon: PolicyIcon },
    ],
  },
  {
    title: "Identity",
    items: [
      { label: "Users", href: "/admin/users", icon: UserIcon },
      { label: "Machine clients", href: "/admin/machines", icon: MachineIcon },
      { label: "Login providers", href: "/admin/login-providers", icon: GroupIcon },
    ],
  },
  {
    title: "Content",
    items: [
      { label: "Skill registry", href: "/admin/skills", icon: SkillIcon },
      { label: "Shared agents", href: "/admin/agents", icon: AgentIcon },
      { label: "Apps", href: "/admin/apps", icon: AppIcon },
    ],
  },
  {
    title: "Integrations",
    items: [
      { label: "Connectors", href: "/admin/connectors", icon: ResourceIcon },
      { label: "Connections", href: "/admin/connections", icon: UserIcon },
      { label: "CLI", href: "/admin/cli", icon: CliIcon },
    ],
  },
  {
    title: "Audit",
    items: [{ label: "Audit logs", href: "/admin/audit", icon: AuditIcon }],
  },
];

/**
 * The one verb an admin filter uses. The public directory searches; the admin finds, which is the
 * verb ten page filters already read, so the shell's own search joins them rather than giving the
 * admin a second verb for one action.
 */
export const ADMIN_FILTER_VERB = "Find";

/** The sections a nav query keeps, dropping the ones it empties. */
export function filterNavGroups(query: string) {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return navGroups;
  return navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.label.toLocaleLowerCase().includes(term)),
    }))
    .filter((group) => group.items.length > 0);
}

/** The id the shell's own skip link points at. */
const SHELL_MAIN_ID = "astryx-app-shell-main";

/**
 * A skip link only moves focus to a target that can take it, and the shell's
 * main landmark carries no tabindex of its own.
 */
export function focusSkipTarget(root: ParentNode) {
  const main = root.querySelector<HTMLElement>(`#${SHELL_MAIN_ID}`);
  if (main) main.tabIndex = -1;
}

export function AdminFrame({
  children,
  canViewStatistics = true,
}: {
  children: ReactNode;
  /** Whether the reader holds weldall:statistics, which the admin layout reads on the server. */
  canViewStatistics?: boolean;
}) {
  const pathname = usePathname();
  const { mode, toggleMode } = useThemeMode();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const navSections = filterNavGroups(navQuery);
  const operationToast = useOperationToast();
  useEffect(() => focusSkipTarget(document), []);
  const selected = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const logOut = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      const result = await authClient.signOut();
      if (result.error) {
        operationToast.error("Could not log out", result.error, "auth-logout");
        setIsLoggingOut(false);
        return;
      }
      queueOperationSuccess("Logged out", "auth-logout");
      window.location.assign("/login");
    } catch (error) {
      operationToast.error("Could not log out", error, "auth-logout");
      setIsLoggingOut(false);
    }
  };

  return (
    <AppShell
      height="fill"
      variant="elevated"
      contentPadding={0}
      sideNav={
        <div
          className="admin-side-nav-frame h-full shrink-0 overflow-hidden transition-[width] duration-300 ease-out"
          style={{ width: isCollapsed ? 48 : 280 }}
        >
          <SideNav
            className="relative"
            collapsible={{
              hasButton: false,
              isCollapsed,
              onCollapsedChange: setIsCollapsed,
            }}
            header={<WeldallHeader />}
            footer={
              <SideNavSection
                title="Preferences"
                isHeaderHidden
                className={isCollapsed ? undefined : "admin-footer-nav"}
              >
                <SideNavCollapseButton aria-expanded={!isCollapsed} />
                <ToggleButton
                  label="Dark mode"
                  icon={<ThemeIcon />}
                  isPressed={mode === "dark"}
                  onPressedChange={() => toggleMode()}
                />
                {/* The wrapper keeps the existing .admin-footer-nav button rule matching. */}
                <div>
                  <Button
                    label="Log out"
                    variant="ghost"
                    icon={<LogoutIcon />}
                    isDisabled={isLoggingOut}
                    onClick={() => void logOut()}
                  />
                </div>
              </SideNavSection>
            }
            style={{ width: "100%" }}
          >
            {/* The nav is the shell's search: every admin page is reachable by name from here. */}
            {isCollapsed ? null : (
              <div className="px-3 pb-2">
                <TextInput
                  hasClear
                  isLabelHidden
                  label={`${ADMIN_FILTER_VERB} admin pages`}
                  onChange={setNavQuery}
                  placeholder={`${ADMIN_FILTER_VERB} admin pages…`}
                  startIcon="search"
                  value={navQuery}
                  width="100%"
                />
              </div>
            )}
            {/* The first item is named Overview, so a heading over it would say the same word
                twice. The section still needs a title, so it gets an empty one and hides it. */}
            <SideNavSection
              title=""
              isHeaderHidden
              className={isCollapsed ? undefined : "admin-section-nav"}
            >
              <SectionNavItem
                label="Overview"
                href="/admin"
                icon={OverviewIcon}
                isSelected={pathname === "/admin"}
              />
              {/* The layout knows the scope, so the nav offers Statistics only to a reader who can
                  open it. The page still gates itself. */}
              {canViewStatistics ? (
                <SectionNavItem
                  label="Statistics"
                  href="/statistics"
                  icon={StatisticsIcon}
                  isSelected={selected("/statistics")}
                />
              ) : null}
            </SideNavSection>
            {navSections.map((group) => (
              <SideNavSection
                key={group.title}
                // A group of one needs no heading: the item's own label names the destination.
                // The section requires a title, so a group of one gets an empty, hidden one.
                title={group.items.length === 1 ? "" : group.title}
                isHeaderHidden={group.items.length === 1}
                className={isCollapsed ? undefined : "admin-section-nav"}
              >
                {group.items.map((item) => (
                  <SectionNavItem key={item.href} {...item} isSelected={selected(item.href)} />
                ))}
              </SideNavSection>
            ))}
            {navSections.length === 0 ? (
              <Text color="secondary" type="supporting">
                No admin page matches “{navQuery.trim()}”.
              </Text>
            ) : null}
          </SideNav>
        </div>
      }
    >
      <div className="min-h-full p-6">{children}</div>
    </AppShell>
  );
}

function SectionNavItem({
  label,
  href,
  icon,
  isSelected,
}: {
  label: string;
  href: string;
  icon: (props: IconProps) => ReactNode;
  isSelected: boolean;
}) {
  return (
    <div className="admin-section-nav-item" data-selected={isSelected || undefined}>
      <SideNavItem label={label} href={href} icon={icon} isSelected={isSelected} />
    </div>
  );
}

function WeldallHeader() {
  const { isCollapsed } = useSideNavCollapse();
  return (
    <a href="/" aria-label="Open skill directory" className="block text-inherit no-underline">
      {isCollapsed ? (
        <div className="flex h-8 items-center justify-center">
          <WeldallMark className="h-auto w-8" />
        </div>
      ) : (
        <div className="admin-brand relative -m-2 flex h-20 w-[calc(100%+1rem)] items-center justify-start overflow-hidden pl-4">
          <WeldallLogo className="relative h-5 w-auto" />
        </div>
      )}
    </a>
  );
}

type IconProps = SVGProps<SVGSVGElement>;

function IconBase(props: IconProps) {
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

function OverviewIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="4" width="7" height="7" rx="1" />
      <rect x="13" y="4" width="7" height="7" rx="1" />
      <rect x="4" y="13" width="7" height="7" rx="1" />
      <rect x="13" y="13" width="7" height="7" rx="1" />
    </IconBase>
  );
}

function StatisticsIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 20h16" />
      <path d="M7 20v-7M12 20V6M17 20v-4" />
    </IconBase>
  );
}

function AuditIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 4h14v16H5z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </IconBase>
  );
}

function PolicyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </IconBase>
  );
}

function CliIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5h16v14H4z" />
      <path d="m7 9 3 3-3 3M12 15h5" />
    </IconBase>
  );
}

function MachineIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4" y="6" width="16" height="12" rx="2" />
      <path d="M8 10h.01M12 10h4M8 14h8M12 3v3" />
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

function ScopeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 5h14v5H5z" />
      <path d="M5 14h14v5H5z" />
      <path d="M8 7.5h.01M8 16.5h.01" />
    </IconBase>
  );
}

function AssignmentIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M15 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1" />
      <circle cx="8.5" cy="7" r="3" />
      <path d="M15 8h7M18.5 4.5v7" />
    </IconBase>
  );
}

function GroupIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="8" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M2 20a6 6 0 0 1 12 0M13 20a5 5 0 0 1 9 0" />
    </IconBase>
  );
}

function UserIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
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

function AgentIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3v3M6 6h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
      <path d="M9 12h.01M15 12h.01M9 16h6" />
    </IconBase>
  );
}

function AppIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <path d="M4 9h16M8 6.5h.01M11 6.5h.01" />
    </IconBase>
  );
}

function ThemeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </IconBase>
  );
}

function LogoutIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 17l5-5-5-5M15 12H3" />
      <path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
    </IconBase>
  );
}
