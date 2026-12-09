import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  providers: [] as unknown[],
  resources: [] as unknown[],
  heldScopes: [] as string[],
  getSession: vi.fn(),
  isAdminEmail: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mocks.providers, error: null, isPending: false }),
}));
vi.mock("@weldall/db", () => ({
  db: { downstreamResource: { findMany: async () => mocks.resources } },
}));
vi.mock("../src/server/policy/resources", () => ({
  effectiveScopesFor: async () => mocks.heldScopes,
}));
vi.mock("../src/server/auth/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("../src/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("../src/server/admin/service", () => ({ isAdminEmail: mocks.isAdminEmail }));
vi.mock("../src/server/admin/login-providers", () => ({
  listLoginProviders: async () => mocks.providers,
}));
vi.mock("../src/server/statistics/access", () => ({ canViewStatistics: async () => false }));
vi.mock("../src/server/agents/service", () => ({ agentsOffered: async () => false }));
vi.mock("../src/server/apps/service", () => ({ appsOffered: async () => false }));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));

import {
  StatusBadge,
  statusBadge,
  type DisabledCause,
  type StatusInput,
} from "../src/app/admin/status-badge";
import LoginProvidersPage from "../src/app/admin/login-providers/page";
import ResourcesPage from "../src/app/resources/page";

const causes: readonly DisabledCause[] = [
  "missing-secret",
  "missing-permission",
  "switched-off",
  "discovery-off",
];

const states: readonly { name: string; input: StatusInput; label: string; shape: string }[] = [
  { name: "enabled", input: { state: "enabled" }, label: "Enabled", shape: "check" },
  {
    name: "disabled by a missing secret",
    input: { state: "disabled", cause: "missing-secret" },
    label: "Disabled",
    shape: "off",
  },
  {
    name: "disabled by a missing permission",
    input: { state: "disabled", cause: "missing-permission" },
    label: "Locked",
    shape: "lock",
  },
  {
    name: "disabled by an administrator",
    input: { state: "disabled", cause: "switched-off" },
    label: "Disabled",
    shape: "off",
  },
  {
    name: "disabled discovery",
    input: { state: "disabled", cause: "discovery-off" },
    label: "Off",
    shape: "off",
  },
  { name: "missing credential", input: { state: "missing" }, label: "Missing", shape: "alert" },
  {
    name: "configured credential",
    input: { state: "configured" },
    label: "Configured",
    shape: "check",
  },
  { name: "test fixture", input: { state: "test" }, label: "Test", shape: "flask" },
];

describe("status vocabulary", () => {
  it("prints the four words the tables share", () => {
    expect([
      statusBadge({ state: "enabled" }).label,
      statusBadge({ state: "disabled", cause: "switched-off" }).label,
      statusBadge({ state: "missing" }).label,
      statusBadge({ state: "configured" }).label,
    ]).toEqual(["Enabled", "Disabled", "Missing", "Configured"]);
  });

  it("gives every state a word and a shape, never colour alone", () => {
    for (const { name, input, label, shape } of states) {
      const html = renderToStaticMarkup(<StatusBadge {...input} />);
      // The label and the glyph are what a reader without colour vision reads the state from.
      expect(html, name).toContain(label);
      expect(html, name).toContain(`data-shape="${shape}"`);
      expect(html, name).toContain('aria-hidden="true"');
    }
  });

  it("distinguishes the four meanings of off by cause, not by the word", () => {
    const reasons = causes.map((cause) => statusBadge({ state: "disabled", cause }).reason);
    expect(new Set(reasons).size).toBe(causes.length);
    expect(reasons).toContain("No client secret is stored.");
    expect(reasons).toContain("Switched off by an administrator.");
    // The permission cause carries the action, so a locked row is not a dead end.
    expect(reasons).toContain(
      "You do not hold the scopes this resource requires. Ask an administrator to grant them.",
    );
  });

  it("keeps the four off states apart once word, shape and cause are read together", () => {
    const keys = states.map(({ input }) => {
      const descriptor = statusBadge(input);
      return `${descriptor.label}|${descriptor.shape}|${descriptor.reason ?? ""}`;
    });
    expect(new Set(keys).size).toBe(states.length);
  });

  it("explains a cause in the row and leaves an on state unexplained", () => {
    expect(statusBadge({ state: "enabled" }).reason).toBeNull();
    expect(statusBadge({ state: "configured" }).reason).toBeNull();
    expect(statusBadge({ state: "disabled", cause: "missing-secret" }).reason).toBe(
      "No client secret is stored.",
    );
  });

  it("lets a directory name a state in its own words", () => {
    const html = renderToStaticMarkup(<StatusBadge label="Available" state="enabled" />);
    expect(html).toContain("Available");
    expect(html).not.toContain("Enabled");
  });
});

describe("public resources availability", () => {
  beforeEach(() => {
    mocks.getSession.mockResolvedValue({ user: { id: "viewer-1", email: "user@example.com" } });
    mocks.isAdminEmail.mockResolvedValue(false);
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect");
    });
    mocks.heldScopes = ["crm:read"];
    mocks.resources = [
      {
        key: "crm",
        name: "Customer CRM",
        resourceIdentifier: "https://crm.seibert.localdev/api",
        scopes: [{ scope: { key: "crm:read", description: "Read customer records." } }],
      },
      {
        key: "expenses",
        name: "Expense Service",
        resourceIdentifier: "https://expenses.seibert.localdev/api",
        scopes: [{ scope: { key: "expenses:read", description: "Read expense reports." } }],
      },
    ];
  });

  it("states the cause and the action on a locked row, not bare text", async () => {
    const html = renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain("Locked");
    expect(html).toContain(
      "You do not hold the scopes this resource requires. Ask an administrator to grant them.",
    );
    // The row says why, so it must not leak the scope key that would say it more precisely.
    expect(html).not.toContain("expenses:read");
  });

  it("gives both availability states a shape beside their colour", async () => {
    const html = renderToStaticMarkup(await ResourcesPage({ searchParams: Promise.resolve({}) }));

    expect(html).toContain("Available");
    expect(html).toContain('data-status="enabled"');
    expect(html).toContain('data-shape="check"');
    expect(html).toContain('data-status="disabled"');
    expect(html).toContain('data-cause="missing-permission"');
    expect(html).toContain('data-shape="lock"');
  });
});

describe("login provider legend", () => {
  const fixture = {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Development fixture",
    buttonLabel: "Development login",
    buttonColor: "#2563eb",
    sortOrder: 0,
    issuer: "https://dev-idp.seibert.localdev",
    allowedEmailDomains: ["example.com"],
    enabled: true,
    hasClientSecret: true,
    management: { type: "manual" },
  };
  const production = {
    id: "00000000-0000-4000-8000-000000000003",
    name: "Company",
    buttonLabel: "Continue with SSO",
    buttonColor: "#2563eb",
    sortOrder: 10,
    issuer: "https://login.acme.com",
    allowedEmailDomains: ["acme.com"],
    enabled: true,
    hasClientSecret: true,
    management: { type: "manual" },
  };

  const shapesIn = (html: string) =>
    [...html.matchAll(/data-shape="([a-z]+)"/g)].map((match) => match[1] ?? "");

  it("teaches only the shapes the table shows", async () => {
    mocks.providers = [
      fixture,
      production,
      { ...production, id: "p-4", name: "Mail", enabled: false, hasClientSecret: false },
    ];
    const html = renderToStaticMarkup(await LoginProvidersPage());

    // The legend renders after the table, so its own group label is the split point.
    const legendAt = html.indexOf('aria-label="Login provider status legend"');
    expect(legendAt).toBeGreaterThan(0);
    const table = shapesIn(html.slice(0, legendAt));
    const legend = shapesIn(html.slice(legendAt));

    // Every shape the legend teaches is one a row actually prints, so the legend cannot drift
    // into explaining a glyph that never appears above it.
    expect(legend.length).toBeGreaterThan(0);
    for (const shape of legend) expect(table, shape).toContain(shape);
    // The two shapes the status column can print are all taught; the fixture marker is
    // text in the identity cell, not a status glyph.
    expect(new Set(legend)).toEqual(new Set(["check", "off"]));
    // The credential column's shapes stay out of a legend that explains row status.
    expect(legend).not.toContain("lock");
    expect(legend).not.toContain("alert");
  });

  it("prints the cause beside a disabled row and the credential state beside it", async () => {
    mocks.providers = [
      { ...production, id: "p-4", name: "Mail", enabled: false, hasClientSecret: false },
    ];
    const html = renderToStaticMarkup(await LoginProvidersPage());

    expect(html).toContain('data-cause="missing-secret"');
    expect(html).toContain("No client secret is stored.");
    expect(html).toContain('data-status="missing"');
    expect(html).toContain("Missing");
  });
});

describe("status surfaces", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const surfaces = [
    "../src/app/admin/resources/resources-table.tsx",
    "../src/app/admin/login-providers/providers-page.tsx",
    "../src/app/resources/page.tsx",
  ];

  it("renders the state through the one component on every surface", () => {
    for (const path of surfaces) expect(read(path), path).toContain("StatusBadge");
  });

  it("leaves no table with a badge of its own", () => {
    for (const path of surfaces.slice(0, 2))
      expect(read(path), path).not.toContain("@astryxdesign/core/Badge");
  });
});
