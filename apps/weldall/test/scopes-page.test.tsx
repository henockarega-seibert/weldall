import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countScopes: vi.fn(),
  effectiveScopesFor: vi.fn(),
  findScopes: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  redirect: vi.fn(),
}));

// The deployment holds five scopes and the signed-in viewer holds two of them.
const deployment = [
  { key: "expenses:read", description: "Read expenses" },
  { key: "expenses:write", description: "Write expenses" },
  { key: "payroll:admin", description: "Administer payroll" },
  { key: "payroll:read", description: "Read payroll" },
  { key: "weldall:administer", description: "Administer Weldall" },
];
const heldKeys = ["expenses:read", "expenses:write"];
const unheldScopes = deployment.filter((scope) => !heldKeys.includes(scope.key));

vi.mock("@weldall/db", () => ({
  db: { scope: { count: mocks.countScopes, findMany: mocks.findScopes } },
}));
vi.mock("../src/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("../src/server/skills/service", () => ({ listVisibleSkillsForScopes: vi.fn() }));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/branding", () => ({ getEffectiveCliLogoUrls: mocks.getLogoUrls }));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: () => false }));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: () => false }));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect, usePathname: () => "/scopes" }));
// The real table is a client component needing the Next router; here it only reports what it got.
vi.mock("../src/app/_components/directory-table", () => ({
  ScopeDirectoryTable: ({ scopes }: { scopes: { key: string; description: string }[] }) => (
    <ul aria-label="scopes table">
      {scopes.map((scope) => (
        <li key={scope.key}>{`${scope.key} ${scope.description}`}</li>
      ))}
    </ul>
  ),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import { REQUEST_INSTRUCTION } from "../src/app/_components/request-access";
import ScopesPage from "../src/app/scopes/page";

beforeEach(() => {
  mocks.countScopes.mockReset().mockResolvedValue(deployment.length);
  mocks.effectiveScopesFor.mockReset().mockResolvedValue(heldKeys);
  // Answers out of the whole deployment, so a query that stopped restricting itself to the held
  // keys would render the unheld ones and break the absence assertions below.
  mocks.findScopes
    .mockReset()
    .mockImplementation(async ({ where }: { where: { key: { in: string[] } } }) =>
      deployment.filter((scope) => where.key.in.includes(scope.key)),
    );
  mocks.getLogoUrls.mockReset().mockResolvedValue({ light: "", dark: "" });
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: "user@example.com" } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
});

async function renderScopesPage() {
  return renderToStaticMarkup(await ScopesPage({ searchParams: Promise.resolve({}) }));
}

describe("scopes page copy", () => {
  it("says the table lists the scopes the viewer holds", async () => {
    const html = await renderScopesPage();

    expect(html).toContain("The table lists the scopes you hold.");
  });

  it("gives the deployment total beside the count the viewer holds", async () => {
    const html = await renderScopesPage();

    expect(html).toContain("You hold 2 of 5 scopes in this deployment.");
  });

  it("still says who grants the scopes the viewer does not hold", async () => {
    const html = await renderScopesPage();

    expect(html).toContain("Scopes you do not hold are granted by an administrator.");
  });
});

describe("scopes page least privilege", () => {
  it("queries only the held keys and renders only those rows", async () => {
    const html = await renderScopesPage();

    expect(mocks.findScopes).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: { in: heldKeys } } }),
    );
    expect(html).toContain("expenses:read Read expenses");
    expect(html).toContain("expenses:write Write expenses");
  });

  it("renders no unheld scope key", async () => {
    const html = await renderScopesPage();

    expect(unheldScopes).toHaveLength(3);
    for (const scope of unheldScopes) {
      expect(html).not.toContain(scope.key);
    }
  });
});

describe("scopes page request action", () => {
  it("offers the missing-scope request without naming any scope key", async () => {
    const html = await renderScopesPage();

    expect(html).toContain(
      "Please grant the missing scope to user@example.com so I can open /scopes.",
    );
    expect(html).toContain(REQUEST_INSTRUCTION);
    expect(html).toContain("Copy request");
    // The request names no key at all, held or unheld.
    const requestLine = html.slice(html.indexOf("Please grant the"));
    for (const scope of deployment) {
      expect(requestLine).not.toContain(scope.key);
    }
  });

  it("drops the request once the viewer holds every deployment scope", async () => {
    mocks.effectiveScopesFor.mockResolvedValue(deployment.map((scope) => scope.key));

    const html = await renderScopesPage();

    expect(html).toContain("You hold 5 of 5 scopes in this deployment.");
    expect(html).not.toContain("Please grant the");
  });
});
