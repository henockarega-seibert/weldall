import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canViewStatistics: vi.fn(),
  effectiveScopesFor: vi.fn(),
  findResources: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  redirect: vi.fn(),
}));

// Two resources: the viewer holds one scope of the CRM resource and none of the expense service.
const resources = [
  {
    key: "crm",
    name: "Customer CRM",
    resourceIdentifier: "https://crm.seibert.localdev/api",
    scopes: [
      { scope: { key: "crm:read", description: "Read customer and opportunity records." } },
      { scope: { key: "crm:write", description: "Create and update customer records." } },
    ],
  },
  {
    key: "expenses",
    name: "Expense Service",
    resourceIdentifier: "https://expenses.seibert.localdev/api",
    scopes: [
      { scope: { key: "expenses:read", description: "Read expense reports." } },
      { scope: { key: "expenses:submit", description: "Submit expense reports." } },
    ],
  },
];

vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: mocks.findResources } },
}));
vi.mock("@/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("@/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("@/server/statistics/access", () => ({
  canViewStatistics: mocks.canViewStatistics,
}));
vi.mock("@/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("@/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("@/server/connectors/configuration", () => ({
  listManagedConnectorConfiguration: async () => ({ connectors: [] }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => "/connectors",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));
// The real dialog keeps its description span in the markup while it is closed, so this one does too.
vi.mock("@astryxdesign/core/AlertDialog", () => ({
  AlertDialog: (props: { description: string; title: string }) => (
    <div data-dialog={props.title}>{props.description}</div>
  ),
}));

import {
  deleteConsequence,
  deleteResourceDescription,
  RepointDialog,
  repointConsequence,
  scopeSelectionSummary,
} from "../src/app/admin/resources/resource-detail";
import { ConnectorsNotice } from "../src/app/connectors/page";
import ResourcesPage from "../src/app/resources/page";

beforeEach(() => {
  mocks.canViewStatistics.mockReset().mockResolvedValue(false);
  mocks.effectiveScopesFor.mockReset().mockResolvedValue(["crm:read"]);
  mocks.findResources.mockReset().mockResolvedValue(resources);
  mocks.getLogoUrls.mockReset().mockResolvedValue({ light: "", dark: "" });
  mocks.getSession
    .mockReset()
    .mockResolvedValue({ user: { id: "user-viewer", email: "viewer@example.com" } });
  mocks.isAdminEmail.mockReset().mockResolvedValue(false);
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
});

async function renderResourcesPage() {
  return renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));
}

/** One row's "Your access" cell: the surface the availability claim has to hold on. */
function accessCell(html: string, key: string): string {
  const start = html.indexOf(`id="directory-row-${key}"`);
  if (start < 0) throw new Error(`no row ${key} in the resources table`);
  const cells = html.slice(start, html.indexOf("</tr>", start)).split("<td");
  return cells[cells.length - 1] ?? "";
}

describe("the resources list says what access each reader has", () => {
  it("names the column for the reader and labels each row's state in their own words", async () => {
    const html = await renderResourcesPage();

    expect(html).toContain("Your access");
    expect(html).not.toContain("Availability");
    // The CRM resource is reachable with the one scope the viewer holds, the expense service is not.
    expect(accessCell(html, "crm")).toContain("Available to you");
    expect(accessCell(html, "expenses")).toContain("Locked");
  });

  it("answers the cell from the scope set the scopes page prints, admin or not", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);

    const html = await renderResourcesPage();

    // /scopes prints effectiveScopesFor for the same reader, so the cell has to answer from it.
    expect(mocks.effectiveScopesFor).toHaveBeenCalledWith("viewer@example.com");
    expect(accessCell(html, "expenses")).toContain("Locked");
    expect(accessCell(html, "expenses")).not.toContain("Available to you");
    expect(accessCell(html, "crm")).toContain("Available to you");
  });

  it("moves the cell when the held scopes move, so the flag alone never decides it", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);
    mocks.effectiveScopesFor.mockResolvedValue(["expenses:read"]);

    const html = await renderResourcesPage();

    expect(accessCell(html, "expenses")).toContain("Available to you");
    expect(accessCell(html, "crm")).toContain("Locked");
  });

  it("carries the admin fact in a marker of its own, beside the availability words", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);

    const html = await renderResourcesPage();

    expect(accessCell(html, "expenses")).toContain("You administer this");
    // The marker is separate: the words around it still answer for the reader's own scopes.
    expect(accessCell(html, "expenses")).toContain("Locked");
  });

  it("shows no admin marker to a reader who does not administer", async () => {
    const html = await renderResourcesPage();

    expect(html).not.toContain("You administer this");
  });

  it("claims no scope for anyone else and offers no 'or you administer' shortcut", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);

    const html = await renderResourcesPage();

    // M10: the page claimed an administrator holds every scope, which /scopes contradicts.
    expect(html).not.toContain("An administrator holds every scope.");
    // Q1: the admin fact belongs in the marker, not in the availability rule.
    expect(html).not.toContain("or you administer Weldall");
  });
});

describe("the delete confirmation states what the warning states", () => {
  it("carries the token consequence and the irreversibility, not just the removal", () => {
    expect(deleteConsequence).toContain("removes its request prefixes");
    expect(deleteConsequence).toContain("tokens already issued against it stop working");
    expect(deleteConsequence).toContain("This cannot be undone.");
  });

  it("names the resource and reads the one shared consequence sentence", () => {
    expect(deleteResourceDescription("Expense Service")).toBe(
      `Delete Expense Service? It ${deleteConsequence}`,
    );
  });
});

describe("the repoint confirmation states what it costs", () => {
  it("carries the breakage sentence while no change is pending", () => {
    const html = renderToStaticMarkup(
      <RepointDialog isSaving={false} onCancel={vi.fn()} onConfirm={vi.fn()} request={null} />,
    );

    expect(html).toContain("breaks every client configured against the current one");
    expect(repointConsequence).toContain(
      "Every token already issued against this resource stops working",
    );
  });
});

describe("the supported scopes field states its count", () => {
  it("says how many of the selected scopes the picker is showing", () => {
    expect(scopeSelectionSummary(6, 3)).toBe(
      "Showing 3 of 6 selected scopes; open the list to see the rest.",
    );
  });

  it("claims no truncation when every selected scope is on screen", () => {
    expect(scopeSelectionSummary(2, 3)).toBe("Showing all 2 selected scopes.");
    expect(scopeSelectionSummary(0, 3)).toBe("No scopes are selected yet.");
  });
});

describe("the connector list says what a connection is", () => {
  it("explains what connecting creates, beside the controls that create it", () => {
    const html = renderToStaticMarkup(
      <ConnectorsNotice
        connect={async () => ({ setupUrl: "/setup" })}
        connectors={[
          {
            audience: "Everyone signed in",
            key: "calendar",
            name: "Calendar",
            permissions: [],
            status: { state: "enabled" },
          },
        ]}
        isAdmin={false}
      />,
    );

    expect(html).toContain("What it creates is a personal connection");
    expect(html).toContain("it does not connect the connector for anyone else");
  });
});
