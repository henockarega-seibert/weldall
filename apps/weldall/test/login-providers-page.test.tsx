import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ providers: [] as unknown[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
// The page renders the real client table, so its hooks answer from the mocked provider list.
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/login-providers",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mocks.providers, error: null, isPending: false }),
}));
vi.mock("@/server/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "admin-1" } }) } },
}));
vi.mock("@/server/admin/login-providers", () => ({
  listLoginProviders: async () => mocks.providers,
}));

import {
  buildBody,
  validateClientSecret,
  validateSortOrder,
  type FormValues,
} from "../src/app/admin/login-providers/oidc-admin-api";
import { StatusBadge } from "../src/app/_components/status-badge";
import {
  isDevelopmentFixture,
  loginProviderStatus,
  statusBadge,
} from "../src/app/_components/status-badge-state";
import Page from "../src/app/admin/login-providers/page";

const fixtureProvider = {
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
const productionProvider = {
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

const draft = {
  providerId: "00000000-0000-4000-8000-000000000001",
  callbackUrl: "https://weldall.example.com/api/auth/callback/00000000-0000-4000-8000-000000000001",
  expectedVersion: 3,
};

const values: FormValues = {
  name: "Company",
  buttonLabel: "Continue with SSO",
  buttonColor: "#2563eb",
  sortOrder: "10",
  issuer: "https://identity.example.com/tenant/",
  discoveryUrl: "https://identity.example.com/.well-known/openid-configuration",
  clientId: "weldall",
  clientSecret: "provider-secret",
  tokenEndpointAuthMethod: "client_secret_post",
  scopes: "openid  profile  email",
  domains: "example.com, weldall.example.com",
  enabled: true,
  acknowledgeAuthority: true,
  acknowledgeLockout: false,
};

describe("login provider form wire contract", () => {
  it("serializes form values into the admin-save body", () => {
    expect(buildBody(draft, values)).toEqual({
      providerId: draft.providerId,
      expectedVersion: 3,
      enabled: true,
      acknowledgeAuthority: true,
      acknowledgeLockout: false,
      config: {
        name: "Company",
        buttonLabel: "Continue with SSO",
        buttonColor: "#2563eb",
        sortOrder: 10,
        issuer: "https://identity.example.com/tenant/",
        discoveryUrl: "https://identity.example.com/.well-known/openid-configuration",
        clientId: "weldall",
        clientSecret: "provider-secret",
        tokenEndpointAuthMethod: "client_secret_post",
        scopes: ["openid", "profile", "email"],
        allowedEmailDomains: ["example.com", "weldall.example.com"],
      },
    });
  });
  it("omits an empty discovery URL, client secret, and blank domains", () => {
    const body = buildBody(draft, {
      ...values,
      discoveryUrl: "",
      clientSecret: "",
      domains: "   ",
    });
    expect(body.config).not.toHaveProperty("discoveryUrl");
    expect(body.config).not.toHaveProperty("clientSecret");
    expect(body.config.allowedEmailDomains).toEqual([]);
    expect(body.config.scopes).toEqual(["openid", "profile", "email"]);
  });
});

describe("login provider form validators", () => {
  it.each([
    [{ value: "" }, "Order is required."],
    [{ value: "1.5" }, "Order must be an integer between -10000 and 10000."],
    [{ value: "-10001" }, "Order must be an integer between -10000 and 10000."],
    [{ value: "10001" }, "Order must be an integer between -10000 and 10000."],
    [{ value: "abc" }, "Order must be an integer between -10000 and 10000."],
    [{ value: 0 }, undefined],
    [{ value: "0" }, undefined],
  ])("sortOrder %j passes %s", ({ value }, expected) => {
    // TanStack Form calls field validator functions with a { value, fieldApi } props
    // object — never a raw value. Passing a raw-value function here breaks silently,
    // so the props-object call is the contract we test.
    expect(validateSortOrder({ value })).toBe(expected);
  });
  it.each([["0"], ["-10000"], ["10000"], [" 7 "], [0]])("accepts sortOrder %s", (value) => {
    expect(validateSortOrder({ value })).toBeUndefined();
  });
  it("requires a client secret for new providers and trims length", () => {
    expect(validateClientSecret("", false)).toBe("Client secret is required.");
    expect(validateClientSecret("", true)).toBeUndefined();
    expect(validateClientSecret("x".repeat(4096), true)).toBeUndefined();
    expect(validateClientSecret("x".repeat(4097), true)).toBe(
      "Client secret must be 4096 characters or less.",
    );
  });
});

describe("shared status badge", () => {
  it.each([
    ["enabled", { state: "enabled" } as const, "Enabled", "check"],
    [
      "disabled",
      { state: "disabled", reason: "No client secret is stored." } as const,
      "Not configured",
      "off",
    ],
    ["test", { state: "test", reason: "Development fixture." } as const, "Test", "flask"],
  ])("carries the %s state in text and shape", (_name, status, label, shape) => {
    const html = renderToStaticMarkup(<StatusBadge {...status} />);
    expect(html).toContain(`data-status="${status.state}"`);
    expect(html).toContain(`data-shape="${shape}"`);
    expect(html).toContain(label);
    // The glyph, not the colour, is what a reader without colour vision reads the state from.
    expect(html).toContain('aria-hidden="true"');
  });

  it("gives every state its own shape", () => {
    expect([
      statusBadge({ state: "enabled" }).shape,
      statusBadge({ state: "disabled", reason: "Because." }).shape,
      statusBadge({ state: "test", reason: "Because." }).shape,
    ]).toEqual(["check", "off", "flask"]);
  });

  it("renders the reason a row is disabled or test, and none for an enabled row", () => {
    expect(statusBadge({ state: "enabled" }).reason).toBeNull();
    expect(statusBadge({ state: "disabled", reason: "No client secret is stored." }).reason).toBe(
      "No client secret is stored.",
    );
    expect(statusBadge({ state: "test", reason: "Development fixture." }).reason).toBe(
      "Development fixture.",
    );
  });
});

describe("development login provider marking", () => {
  it("marks the seeded fixture as test, not production", () => {
    expect(isDevelopmentFixture(fixtureProvider)).toBe(true);
    const status = loginProviderStatus(fixtureProvider);
    expect(status.state).toBe("test");
    expect(status).toHaveProperty("reason");
    expect((status as { reason: string }).reason).toContain("reserved development accounts");
    expect(renderToStaticMarkup(<StatusBadge {...status} />)).toContain("Test");
  });

  it("leaves a production provider unmarked", () => {
    expect(isDevelopmentFixture(productionProvider)).toBe(false);
    expect(loginProviderStatus(productionProvider)).toEqual({ state: "enabled" });
  });

  it("marks a provider that allows the reserved documentation domain", () => {
    expect(
      isDevelopmentFixture({
        ...productionProvider,
        allowedEmailDomains: ["acme.com", "example.com"],
      }),
    ).toBe(true);
  });

  it.each([
    [true, "Switched off by an administrator."],
    [false, "No client secret is stored."],
  ])("states why a disabled provider is off (secret stored: %s)", (hasClientSecret, reason) => {
    const status = loginProviderStatus({ ...productionProvider, enabled: false, hasClientSecret });
    expect(status.state).toBe("disabled");
    expect(status).toHaveProperty("reason", reason);
  });

  it("names both facts on a disabled fixture", () => {
    const status = loginProviderStatus({ ...fixtureProvider, enabled: false });
    expect(status.state).toBe("disabled");
    expect((status as { reason: string }).reason).toContain("Switched off by an administrator.");
    expect((status as { reason: string }).reason).toContain("development fixture");
  });
});

describe("login providers page", () => {
  /** The text a reader sees: the text nodes only, so an aria-label is not counted twice. */
  const visibleText = (html: string) =>
    [...html.matchAll(/>([^<>]+)</g)].map((match) => match[1]).join(" ");

  /** One table row's markup. The chunk before the first `<tr>` is the banner above the table. */
  const rowContaining = (html: string, text: string) => {
    const row = html
      .split("<tr")
      .slice(1)
      .find((part) => part.includes(text));
    if (!row) throw new Error(`No table row names ${text}.`);
    return row;
  };

  it("renders a row for each configured provider", async () => {
    mocks.providers = [fixtureProvider, productionProvider];
    const html = renderToStaticMarkup(await Page());
    // The route shipped an error boundary while its body called a client module's function, so a
    // page that renders its own rows is the regression this asserts.
    expect(html).not.toContain("Something went wrong");
    expect(html).toContain("Development fixture");
    expect(html).toContain("Development login");
    expect(html).toContain("https://dev-idp.seibert.localdev");
    expect(html).toContain("Company");
    expect(html).toContain("https://login.acme.com");
    expect(html).toContain("Enabled");
    expect(html).toContain("Configured");
    expect(html).toContain("Edit Development fixture");
  });

  it("explains what an OIDC provider grants beside the table", async () => {
    mocks.providers = [];
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("OIDC providers assert identity, not Weldall permissions.");
    expect(html).toContain("A provider asserts identity and grants no Weldall permissions.");
    expect(html).toContain("scope assignments");
    expect(html).toContain("group assignments");
  });

  it("marks the development fixture above the table", async () => {
    mocks.providers = [fixtureProvider];
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("This deployment signs in through a test provider");
    expect(html).toContain("Development fixture (https://dev-idp.seibert.localdev)");
    expect(html).toContain("is a development fixture");
    expect(html).toContain("not a production identity provider");
  });

  it("names several fixtures in the plural", async () => {
    mocks.providers = [
      fixtureProvider,
      { ...fixtureProvider, name: "Second fixture", issuer: "https://second-idp.localdev" },
    ];
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("are development fixtures");
    expect(html).toContain("Second fixture (https://second-idp.localdev)");
  });

  it("leaves a production deployment without the test banner", async () => {
    mocks.providers = [productionProvider];
    const html = renderToStaticMarkup(await Page());
    expect(html).not.toContain("This deployment signs in through a test provider");
  });

  it("explains both row states with the shared badge", async () => {
    mocks.providers = [];
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('aria-label="Login provider status legend"');
    expect(html).toContain('data-status="enabled"');
    expect(html).toContain('data-status="disabled"');
    // The fixture marker is text in the identity cell, not a status glyph.
    expect(html).not.toContain('data-status="test"');
  });

  it("keeps the on/off state in Status and the fixture marker in the identity cell", async () => {
    mocks.providers = [fixtureProvider, productionProvider];
    const html = renderToStaticMarkup(await Page());
    // Provider, Issuer, Status, Order, Credential: the marker goes in the cell that names the
    // provider, as /admin/users puts it in the identity cell.
    const cells = rowContaining(html, "Development fixture").split("<td");

    expect(visibleText(cells[1] ?? "")).toContain("Test data");
    expect(cells[1]).toContain('data-fixture="true"');
    expect(cells[3]).toContain('data-status="enabled"');
    expect(visibleText(cells[3] ?? "")).toContain("Enabled");
    expect(visibleText(cells[3] ?? "")).not.toContain("Test");
  });

  it("still prints Disabled in Status for a fixture that is switched off", async () => {
    mocks.providers = [{ ...fixtureProvider, enabled: false }];
    const html = renderToStaticMarkup(await Page());
    const cells = rowContaining(html, "Development fixture").split("<td");

    expect(cells[3]).toContain('data-status="disabled"');
    expect(visibleText(cells[3] ?? "")).toContain("Disabled");
    expect(cells[1]).toContain('data-fixture="true"');
  });

  it("leaves a production provider's row unmarked", async () => {
    mocks.providers = [productionProvider];
    const html = renderToStaticMarkup(await Page());

    expect(rowContaining(html, "Company")).not.toContain("data-fixture");
  });
});

describe("login providers page server boundary", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

  it("keeps the page's helpers in a module a server component may call", () => {
    const state = read("../src/app/_components/status-badge-state.ts");
    // A helper module that pulls anything in can pull in the client badge again.
    expect(state).not.toContain('"use client"');
    expect(state).not.toMatch(/^import /m);

    // A server component may render the client component, but calling a plain function that lives
    // in a "use client" module throws React #441 at request time: that is how this route shipped
    // an error boundary.
    const page = read("../src/app/admin/login-providers/page.tsx");
    const clientImports = [
      ...page.matchAll(
        /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"[^"]*_components\/status-badge"/g,
      ),
    ]
      .flatMap((match) => (match[1] ?? "").split(","))
      .map((name) => name.trim())
      .filter(Boolean);
    expect(clientImports).toEqual(["StatusBadge"]);
  });
});
