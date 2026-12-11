import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countScopes: vi.fn(),
  effectiveScopesFor: vi.fn(),
  findResources: vi.fn(),
  findScopes: vi.fn(),
  getLogoUrls: vi.fn(),
  getSession: vi.fn(),
  listVisibleSkillsForScopes: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@weldall/db", () => ({
  db: {
    downstreamResource: { findMany: mocks.findResources },
    scope: { count: mocks.countScopes, findMany: mocks.findScopes },
  },
}));
vi.mock("../src/server/policy/resources", () => ({
  effectiveScopesFor: mocks.effectiveScopesFor,
}));
vi.mock("../src/server/skills/service", () => ({
  listVisibleSkillsForScopes: mocks.listVisibleSkillsForScopes,
}));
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
  ResourceDirectoryTable: ({ resources }: { resources: { key: string }[] }) => (
    <ul aria-label="resources table">
      {resources.map((resource) => (
        <li key={resource.key}>{resource.key}</li>
      ))}
    </ul>
  ),
  ScopeDirectoryTable: ({ scopes }: { scopes: { key: string; description: string }[] }) => (
    <ul aria-label="scopes table">
      {scopes.map((scope) => (
        <li key={scope.key}>{`${scope.key} ${scope.description}`}</li>
      ))}
    </ul>
  ),
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));

import ResourcesPage, { metadata as resourcesMetadata } from "../src/app/resources/page";
import ScopesPage, { metadata as scopesMetadata } from "../src/app/scopes/page";
import {
  countDirectoryScopes,
  listDirectoryScopes,
  listSearchablePrimitives,
} from "../src/server/directory/search";

const heldScopes = [
  { key: "expenses:read", description: "Read expenses" },
  { key: "expenses:write", description: "Write expenses" },
];

beforeEach(() => {
  mocks.countScopes.mockReset().mockResolvedValue(9);
  mocks.effectiveScopesFor.mockReset().mockResolvedValue(["expenses:read", "expenses:write"]);
  mocks.findScopes.mockReset().mockResolvedValue(heldScopes);
  mocks.findResources
    .mockReset()
    .mockResolvedValue([
      { key: "expenses", name: "Expenses", resourceIdentifier: "https://expenses.example/api" },
    ]);
  mocks.listVisibleSkillsForScopes.mockReset().mockResolvedValue({ items: [], warnings: [] });
  mocks.getLogoUrls.mockReset().mockResolvedValue({ light: "", dark: "" });
  mocks.getSession.mockReset().mockResolvedValue({ user: { email: "user@example.com" } });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
});

describe("scope directory counts", () => {
  it("counts the deployment total in one unscoped query", async () => {
    await expect(countDirectoryScopes()).resolves.toBe(9);

    expect(mocks.countScopes).toHaveBeenCalledOnce();
    expect(mocks.countScopes).toHaveBeenCalledWith();
  });

  it("still loads only the scopes granted to the signed-in user", async () => {
    await expect(listDirectoryScopes("user@example.com")).resolves.toEqual(heldScopes);

    expect(mocks.effectiveScopesFor).toHaveBeenCalledWith("user@example.com");
    expect(mocks.findScopes).toHaveBeenCalledWith({
      where: { key: { in: ["expenses:read", "expenses:write"] } },
      orderBy: { key: "asc" },
      select: { key: true, description: true },
    });
  });

  it("keeps the search index limited to the held scopes", async () => {
    await expect(listSearchablePrimitives("user@example.com")).resolves.toEqual([
      {
        type: "resource",
        id: "expenses",
        label: "Expenses",
        description: "https://expenses.example/api",
      },
      {
        type: "scope",
        id: "expenses:read",
        label: "expenses:read",
        description: "Read expenses",
      },
      {
        type: "scope",
        id: "expenses:write",
        label: "expenses:write",
        description: "Write expenses",
      },
    ]);

    expect(mocks.countScopes).not.toHaveBeenCalled();
  });
});

describe("scopes page", () => {
  it("summarises how many of the deployment scopes the viewer holds", async () => {
    const html = renderToStaticMarkup(await ScopesPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain("You hold 2 of 9 scopes");
    expect(html).toContain("Scopes you do not hold are granted by an administrator.");
  });

  it("renders only held scopes and no other scope detail", async () => {
    const html = renderToStaticMarkup(await ScopesPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain("expenses:read Read expenses");
    expect(html).toContain("expenses:write Write expenses");
    expect(mocks.findScopes).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: { in: ["expenses:read", "expenses:write"] } } }),
    );
    expect(html).not.toContain("payroll:admin");
    expect(html).not.toContain("other@example.com");
  });

  it("exports its own document title", () => {
    expect(scopesMetadata).toMatchObject({ title: "Scopes" });
  });
});

describe("resources page", () => {
  it("exports its own document title and lists the resources", async () => {
    const html = renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain("expenses");
    expect(resourcesMetadata).toMatchObject({ title: "Resources" });
  });
});
