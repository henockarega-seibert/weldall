import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ providers: [] as unknown[] }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/login-providers",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mocks.providers, error: null, isPending: false }),
}));

import { LoginProvidersPage } from "../src/app/admin/login-providers/providers-page";

/** A provider whose issuer is as long as a real Entra one, which is what the column has to survive. */
const provider = {
  id: "00000000-0000-4000-8000-000000000003",
  name: "Company",
  buttonLabel: "Continue with SSO",
  buttonColor: "#2563eb",
  sortOrder: 10,
  issuer: "https://login.microsoftonline.com/8f4c1c1e-8f2a-4f6b-9a1e-6d5c3b2a1908/v2.0",
  discoveryUrl: null,
  clientId: "3f7a1d92-6b44-4c8e-9a0f-2d1b6e5c7a90",
  tokenEndpointAuthMethod: "client_secret_post",
  scopes: ["openid", "profile", "email"],
  allowedEmailDomains: ["acme.com"],
  enabled: true,
  environmentManaged: false,
  version: 3,
  hasClientSecret: true,
  validatedAt: "2026-12-01T10:00:00.000Z",
  readiness: "READY",
  management: { type: "manual" },
  callbackUrl: "https://weldall.example.com/api/auth/callback/00000000-0000-4000-8000-000000000003",
};

const render = async () => {
  mocks.providers = [provider];
  return renderToStaticMarkup(<LoginProvidersPage />);
};

/** One table row's markup, so a cell assertion cannot be satisfied by another cell. */
const rowContaining = (html: string, text: string) => {
  const row = html
    .split("<tr")
    .slice(1)
    .find((part) => part.includes(text));
  if (!row) throw new Error(`No table row names ${text}.`);
  return row.split("<td");
};

describe("login providers table cells", () => {
  it("shows the stored client ID beside a copy control", async () => {
    const cells = rowContaining(await render(), "Company");
    // Provider, Issuer, Status, Client ID: the credential the identity provider issued sits next
    // to the state it is needed for.
    expect(cells[4]).toContain(provider.clientId);
    expect(cells[4]).toContain('aria-label="Copy Company client ID"');
    // Long client IDs are truncated with the shared fade rather than pushing the table wider.
    expect(cells[4]).toContain("admin-table-overflow-fade");
  });

  it("wraps the issuer instead of hiding its tail behind a hover title", async () => {
    const cells = rowContaining(await render(), "Company");
    expect(cells[2]).toContain(provider.issuer);
    expect(cells[2]).toContain("break-all");
    expect(cells[2]).not.toContain("admin-table-overflow-fade");
    expect(cells[2]).toContain('aria-label="Copy Company issuer"');
  });

  it("puts a keyboard-reachable copy button in each copyable cell", async () => {
    const html = await render();
    // The row itself is a click target, so the control is a real button that the row click ignores.
    expect(html).toMatch(/<button[^>]*aria-label="Copy Company client ID"/);
    expect(html).toMatch(/<button[^>]*aria-label="Copy Company issuer"/);
  });
});

/** The glossary block, so a term cannot be satisfied by a column header of the same name. */
const legendOf = (html: string) => {
  const start = html.indexOf('aria-label="Login provider column legend"');
  if (start < 0) throw new Error("No login provider column legend.");
  return html.slice(start, html.indexOf("</dl>", start));
};

describe("login providers table glossary", () => {
  it("defines Order, including what a shared domain means", async () => {
    const legend = legendOf(await render());
    expect(legend).toContain(">Order<");
    expect(legend).toContain("Lower numbers come first on the login page");
    // Two providers on one domain do not compete: the answer a cutover needs.
    expect(legend).toContain("when two providers list the same domain both accept that address");
    expect(legend).toContain("neither takes precedence");
  });

  it("defines Credential in one line", async () => {
    const legend = legendOf(await render());
    expect(legend).toContain(">Credential<");
    expect(legend).toContain("a provider without one cannot be enabled");
  });
});

describe("login providers table viewport", () => {
  it("carries the shared accessible name on the table and a focusable region", async () => {
    const html = await render();
    expect(html).toMatch(/<table[^>]*aria-label="Login providers table"/);
    expect(html).toMatch(/<div[^>]*role="region"[^>]*tabindex="0"/);
    // The group wrapper named the region and left the table unnamed, which is what Q21 measured.
    expect(html).not.toContain('role="group" aria-label="Login providers table"');
  });
});

describe("login providers removal path", () => {
  it("names infrastructure as code as the way a provider is removed", async () => {
    const html = await render();
    expect(html).toContain("Removing a provider is an infrastructure-as-code change");
    expect(html).toContain("import it, drop its declaration");
    expect(html).toContain("This page has no delete action");
    expect(html).toContain(
      'href="https://docs.weldall.ai/infrastructure-as-code/#public-configuration-ui-only-credentials"',
    );
  });
});
