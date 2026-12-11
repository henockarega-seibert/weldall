"use client";

import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { Heading } from "@astryxdesign/core/Heading";

type AdminRoute =
  | "audit"
  | "cli"
  | "resources"
  | "connectors"
  | "connections"
  | "machines"
  | "scopes"
  | "assignments"
  | "group-assignments"
  | "group-providers"
  | "login-providers"
  | "users"
  | "skills"
  | "agents"
  | "client-policies"
  | "apps";

const adminSectionTitles: Record<AdminRoute, string> = {
  connectors: "Connectors",
  connections: "Connections",
  audit: "Audit logs",
  cli: "CLI",
  machines: "Machine clients",
  resources: "Resources",
  scopes: "Scopes",
  assignments: "Scope assignments",
  "group-assignments": "Group assignments",
  "login-providers": "Login providers",
  "group-providers": "Group providers",
  users: "Users",
  skills: "Skill registry",
  agents: "Shared agents",
  "client-policies": "Client policies",
  apps: "Apps",
};

function resolveAdminRoute(pathname: string): AdminRoute | null {
  if (pathname.startsWith("/admin/connectors")) return "connectors";
  if (pathname.startsWith("/admin/connections")) return "connections";
  if (pathname.startsWith("/admin/audit")) return "audit";
  if (pathname.startsWith("/admin/client-policies")) return "client-policies";
  if (pathname.startsWith("/admin/cli")) return "cli";
  if (pathname.startsWith("/admin/machines")) return "machines";
  if (pathname.startsWith("/admin/resources")) return "resources";
  if (pathname.startsWith("/admin/assignments")) return "assignments";
  if (pathname.startsWith("/admin/group-assignments")) return "group-assignments";
  if (pathname.startsWith("/admin/group-providers")) return "group-providers";
  if (pathname.startsWith("/admin/login-providers")) return "login-providers";
  if (pathname.startsWith("/admin/users")) return "users";
  if (pathname.startsWith("/admin/skills")) return "skills";
  if (pathname.startsWith("/admin/agents")) return "agents";
  if (pathname.startsWith("/admin/apps")) return "apps";
  if (pathname.startsWith("/admin/scopes")) return "scopes";
  return null;
}

/** The herocrumb title an admin path renders, or null where the page sets its own. */
export function adminRouteTitle(pathname: string): string | null {
  const route = resolveAdminRoute(pathname);
  return route ? adminSectionTitles[route] : null;
}

/** Writes the herocrumb title to the tab; null leaves it to the next route. */
export function applyDocumentTitle(title: string | null) {
  if (title) document.title = `${title}: Weldall`;
}

/**
 * The collection names a public page also carries. The admin renders the nav's name as its heading,
 * so the tab alone says which side of the product the reader is on: these collections read
 * "Admin Connectors" in the tab and "Connectors" in the heading.
 */
const NAMES_A_PUBLIC_PAGE_SHARES = new Set(["Connectors", "Resources", "Scopes"]);

/**
 * The tab's name for an admin page. Only a collection's name is qualified, and only where a public
 * page answers to it; a page that names its own object already has a name no other page carries.
 */
export function adminDocumentTitle(routeTitle: string | null, title: string | null): string | null {
  if (!title || title !== routeTitle) return title;
  return NAMES_A_PUBLIC_PAGE_SHARES.has(title) ? `Admin ${title}` : title;
}

/**
 * The name a page renders. A page may name itself, but it may not qualify a name
 * the nav already gives: the page that said "Admin connectors" reads "Connectors".
 * The qualifier strip applies to the nav's own name only, so detail pages keep theirs.
 */
export function adminPageTitle(routeTitle: string | null, pageTitle: string | null): string | null {
  if (!routeTitle || !pageTitle || pageTitle === routeTitle) return pageTitle ?? routeTitle;
  return pageTitle.toLowerCase() === `admin ${routeTitle}`.toLowerCase() ? routeTitle : pageTitle;
}

/** The one verb the admin creates with. */
const ADD_VERB = "Add";
/** Verbs the admin collections used before they shared one. */
const RETIRED_CREATE_VERBS = ["Create", "Register"];

/** Reads a create control as "Add <object>" and leaves every other label alone. */
export function addVerbLabel(label: string): string {
  const retired = RETIRED_CREATE_VERBS.find(
    (verb) => label === verb || label.startsWith(`${verb} `),
  );
  return retired ? `${ADD_VERB}${label.slice(retired.length)}` : label;
}

/**
 * Every admin collection renders its create control into the action slot, so the
 * one verb is applied here rather than in sixteen page components.
 */
export function unifyCreateVerb(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(unifyCreateVerb);
  if (!isValidElement<{ label?: unknown; children?: ReactNode }>(node)) return node;
  const { label, children } = node.props;
  // A render-prop child is a function, not a node: wrap it so the tree it returns is
  // rewritten too, because cloning it into an array drops the control it renders.
  if (typeof children === "function") {
    const render = children as (...args: unknown[]) => ReactNode;
    const wrapped = (...args: unknown[]) => unifyCreateVerb(render(...args));
    return cloneElement(node, {}, wrapped as unknown as ReactNode);
  }
  const verbLabel = typeof label === "string" ? addVerbLabel(label) : label;
  const verbChildren = children == null ? children : Children.map(children, unifyCreateVerb);
  if (verbLabel === label && verbChildren === children) return node;
  return cloneElement(node, verbLabel === label ? {} : { label: verbLabel }, verbChildren);
}

const ActionsContext = createContext<HTMLDivElement | null>(null);
const TitleContext = createContext<Dispatch<SetStateAction<string | null>>>(() => undefined);

export function AdminPageChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [actionsTarget, setActionsTarget] = useState<HTMLDivElement | null>(null);
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  const routeTitle = useMemo(() => adminRouteTitle(pathname), [pathname]);
  const title = adminPageTitle(routeTitle, titleOverride);

  // Admin titles resolve in the client, so the root layout's %s template never
  // sees them; set the same title here. Without one, leave it to the next route.
  useEffect(() => {
    applyDocumentTitle(adminDocumentTitle(routeTitle, title));
  }, [routeTitle, title]);

  return (
    <TitleContext value={setTitleOverride}>
      <ActionsContext value={actionsTarget}>
        <div className="-mx-6 -mt-6 flex flex-col gap-6">
          <Herocrumbs title={title} setActionsTarget={setActionsTarget} />
          <div className="flex w-full flex-col gap-6 px-6 pb-6">{children}</div>
        </div>
      </ActionsContext>
    </TitleContext>
  );
}

export function HerocrumbsActions({ children }: { children: ReactNode }) {
  const target = useContext(ActionsContext);
  return target ? createPortal(unifyCreateVerb(children), target) : null;
}

export function HerocrumbsTitle({ title }: { title: string }) {
  const setTitle = useContext(TitleContext);

  useEffect(() => {
    setTitle(title);
    return () => setTitle((currentTitle) => (currentTitle === title ? null : currentTitle));
  }, [setTitle, title]);

  return null;
}

function Herocrumbs({
  setActionsTarget,
  title,
}: {
  setActionsTarget: (target: HTMLDivElement | null) => void;
  title: string | null;
}) {
  return (
    <section className="relative flex min-h-20 items-center px-6 py-4">
      {/* Actions wrap below the title when they do not fit beside it. */}
      <div className="relative flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {title ? (
          <Heading level={1} color="inherit" className="shrink-0">
            {title}
          </Heading>
        ) : null}
        <div
          ref={setActionsTarget}
          className="herocrumbs-actions ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 empty:hidden"
        />
      </div>
    </section>
  );
}
