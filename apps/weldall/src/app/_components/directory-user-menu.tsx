"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@astryxdesign/core/Avatar";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { authClient } from "@/lib/auth-client";
import { useThemeMode } from "../providers";
import { BrowseNav, IconBase, ScopeIcon, type IconProps } from "./directory-header";
import { DirectoryPrimitiveSearch } from "./directory-primitive-search";

export function DirectoryUserMenu({
  email,
  isAdmin,
  canViewStatistics,
  showAgents = false,
  showApps = false,
}: {
  email: string;
  isAdmin: boolean;
  canViewStatistics: boolean;
  /** A resource publishes shared agents (`agentsOffered`): the Agents tab is shown. */
  showAgents?: boolean;
  /** A resource publishes apps (`appsOffered`): the Apps tab is shown. */
  showApps?: boolean;
}) {
  const router = useRouter();
  const { mode, toggleMode } = useThemeMode();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const logOut = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    await authClient.signOut();
    window.location.assign("/");
  };

  return (
    <>
      <DirectoryPrimitiveSearch />

      <BrowseNav
        canViewStatistics={canViewStatistics}
        isAdmin={isAdmin}
        showAgents={showAgents}
        showApps={showApps}
      />

      <DropdownMenu
        button={{
          isIconOnly: true,
          label: `Account: ${email}`,
          icon: <Avatar name={email} alt={email} size={36} />,
          variant: "ghost",
          className: "directory-avatar-trigger",
        }}
        items={[
          {
            type: "section",
            title: email,
            items: [
              {
                label: "Your scopes",
                icon: <ScopeIcon />,
                onClick: () => router.push("/scopes"),
              },
              {
                label: mode === "dark" ? "Dark mode, on" : "Dark mode, off",
                icon: <ThemeIcon />,
                onClick: toggleMode,
              },
              {
                label: "Log out",
                icon: <LogoutIcon />,
                isDisabled: isLoggingOut,
                onClick: () => void logOut(),
              },
            ],
          },
        ]}
      />
    </>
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
