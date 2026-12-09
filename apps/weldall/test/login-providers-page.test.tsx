import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ providers: [] as unknown[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: "admin-1" } }) } },
}));
vi.mock("@/server/admin/login-providers", () => ({
  listLoginProviders: async () => mocks.providers,
}));
vi.mock("../src/app/admin/login-providers/providers-page", () => ({
  LoginProvidersPage: () => null,
}));

import {
  buildBody,
  validateClientSecret,
  validateSortOrder,
  type FormValues,
} from "../src/app/admin/login-providers/oidc-admin-api";
import {
  isDevelopmentFixture,
  loginProviderStatus,
  StatusBadge,
  statusBadge,
} from "../src/app/_components/status-badge";
import Page from "../src/app/admin/login-providers/page";

const fixtureProvider = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "Development fixture",
  issuer: "https://dev-idp.seibert.localdev",
  allowedEmailDomains: ["example.com"],
  enabled: true,
  hasClientSecret: true,
};
const productionProvider = {
  id: "00000000-0000-4000-8000-000000000003",
  name: "Company",
  issuer: "https://login.acme.com",
  allowedEmailDomains: ["acme.com"],
  enabled: true,
  hasClientSecret: true,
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
      "Disabled",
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

  it("explains all three row states with the shared badge", async () => {
    mocks.providers = [];
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('aria-label="Login provider status legend"');
    expect(html).toContain('data-status="enabled"');
    expect(html).toContain('data-status="disabled"');
    expect(html).toContain('data-status="test"');
  });
});
