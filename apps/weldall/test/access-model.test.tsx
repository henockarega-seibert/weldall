import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
// The toasts belong to a provider this render has none of; the nav is what this file checks.
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));

import { AdminFrame } from "../src/app/_components/admin-frame";
import { GroupProvidersEmptyState } from "../src/app/admin/empty-state";

/**
 * The overview and its layout are server components with a database behind them. Their copy and
 * wiring are read from the source, the way admin-overview.test.tsx and empty-state-consistency.test.tsx
 * already read the overview, and admin-overview.test.tsx renders the page itself.
 */
const overviewSource = () =>
  readFileSync(new URL("../src/app/admin/page.tsx", import.meta.url), "utf8");
const layoutSource = () =>
  readFileSync(new URL("../src/app/admin/layout.tsx", import.meta.url), "utf8");

/** JSX wraps a sentence across lines, so a source read has to be read as one line. */
const flat = (source: string): string => source.replace(/\s+/g, " ");

function textOf(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim();
}

const renderFrame = (canViewStatistics?: boolean) =>
  renderToStaticMarkup(
    <AdminFrame canViewStatistics={canViewStatistics}>
      <p>page</p>
    </AdminFrame>,
  );

/**
 * The Access group in dependency order: the objects an assignment grants, the provider that reads
 * groups, the group assignment that needs it, the person-level assignment, then the policies a group
 * can carry. The overview's access chain prints the three chain steps in this same order.
 */
const accessOrder = [
  { href: "/admin/resources", label: "Resources" },
  { href: "/admin/scopes", label: "Scopes" },
  { href: "/admin/group-providers", label: "Group providers" },
  { href: "/admin/group-assignments", label: "Group assignments" },
  { href: "/admin/assignments", label: "Scope assignments" },
  { href: "/admin/client-policies", label: "Client policies" },
] as const;

/** The rendered links of one sidebar section, in the order the sidebar prints them. */
function sectionLinks(html: string, title: string, nextTitle: string): string[] {
  const start = html.indexOf(`>${title}<`);
  const end = html.indexOf(`>${nextTitle}<`);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return [...html.slice(start, end).matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
}

beforeEach(() => {
  mocks.pathname.current = "/admin";
});

describe("Access group order", () => {
  it("lists the access chain in dependency order, providers before the assignments that need them", () => {
    const links = sectionLinks(renderFrame(), "Access", "Identity");

    expect(links).toEqual(accessOrder.map(({ href }) => href));
  });

  it("puts a group provider before the group assignment that reads its groups", () => {
    const links = sectionLinks(renderFrame(), "Access", "Identity");

    expect(links.indexOf("/admin/group-providers")).toBeLessThan(
      links.indexOf("/admin/group-assignments"),
    );
  });

  it("puts both assignment lists after the objects they grant", () => {
    const links = sectionLinks(renderFrame(), "Access", "Identity");
    const granted = Math.max(links.indexOf("/admin/scopes"), links.indexOf("/admin/resources"));

    expect(links.indexOf("/admin/group-assignments")).toBeGreaterThan(granted);
    expect(links.indexOf("/admin/assignments")).toBeGreaterThan(granted);
  });

  it("names each Access link with its own label", () => {
    const html = renderFrame();

    for (const { href } of accessOrder) expect(html).toContain(`href="${href}"`);
    for (const { label } of accessOrder) expect(html).toContain(`>${label}<`);
  });
});

describe("Statistics in the admin navigation", () => {
  it("offers Statistics to the administrator who holds the scope", () => {
    const html = renderFrame(true);

    expect(html).toContain('href="/statistics"');
    expect(html).toContain(">Statistics<");
  });

  it("hides Statistics from an administrator without weldall:statistics", () => {
    const html = renderFrame(false);

    expect(html).not.toContain('href="/statistics"');
    expect(html).not.toContain(">Statistics<");
    // The rest of the overview stays, so the reader keeps the page the nav opens.
    expect(html).toContain('href="/admin"');
  });

  it("offers Statistics when the caller says nothing, so a bare render keeps the link", () => {
    expect(renderFrame()).toContain('href="/statistics"');
  });

  it("takes the flag from the layout, which reads the scope for the signed-in person", () => {
    const source = flat(layoutSource());

    expect(source).toContain("canViewStatistics(session.user.email)");
    expect(source).toContain("canViewStatistics={showStatistics}");
  });
});

describe("the group path on the overview", () => {
  it("takes it as the decision for a team that already has directory groups", () => {
    const source = flat(overviewSource());

    expect(source).toContain("The group path is optional.");
    expect(source).toContain("It is the one to take when the team already has directory groups");
    expect(source).not.toContain("can wait");
  });

  it("names the directory and the credential the provider needs", () => {
    const source = flat(overviewSource());

    for (const field of [
      "Microsoft Entra ID",
      "directory (tenant) ID",
      "application (client) ID",
      "client secret",
    ]) {
      expect(source).toContain(field);
    }
  });

  it("says the same thing as the provider empty state about which step comes first", () => {
    const source = flat(overviewSource());
    const providerPage = textOf(renderToStaticMarkup(<GroupProvidersEmptyState count={0} />));

    // Both pages state the order and the email alternative in the same words. The provider
    // sentence itself is pinned by empty-states, people-groups-copy and admin-overview.
    expect(source).toContain("a group provider has to exist first");
    expect(providerPage).toContain("the provider that reads groups from the directory");
    expect(providerPage).toContain("create a group assignment for each group it should grant");
    expect(source).toContain("An email assignment grants the same scopes to");
    expect(providerPage).toContain("Group providers come first.");
  });
});

describe("what weldall:administer opens", () => {
  it("says the scope opens the whole administration area", () => {
    expect(flat(overviewSource())).toContain(
      "weldall:administer opens this whole administration area",
    );
  });

  it("names destinations the sidebar offers", () => {
    const html = renderFrame(true);

    for (const path of [
      "resources",
      "scopes",
      "assignments",
      "group-providers",
      "group-assignments",
      "client-policies",
      "users",
      "machines",
      "login-providers",
      "skills",
      "agents",
      "apps",
      "connectors",
      "connections",
      "cli",
      "audit",
    ]) {
      expect(html).toContain(`href="/admin/${path}"`);
    }
  });

  it("says Statistics needs its own scope, so the reader does not go looking for it here", () => {
    const source = flat(overviewSource());

    expect(source).toContain("It does not open Statistics, which needs weldall:statistics");
    expect(source).not.toContain("Statistics, which needs weldall:administer");
  });
});
