import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pathname: { current: "/admin/cli" },
  loginProviders: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.current,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("../src/app/providers", () => ({
  useThemeMode: () => ({ mode: "light", toggleMode: vi.fn() }),
}));
vi.mock("../src/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
// The toasts belong to a provider this render has none of; the nav and the form are what this file checks.
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));
// The page sets its title through the admin chrome, whose override lands in an
// effect the static renderer never runs; the mock records what the page passes.
vi.mock("../src/app/_components/herocrumbs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/app/_components/herocrumbs")>()),
  HerocrumbsTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

// The appearance form is a client page with its own query client; the page tests
// below check the frame, and the form block renders the real form through
// importActual with the query layer mocked instead.
vi.mock("../src/app/admin/cli/cli-settings", () => ({
  CliSettings: () => <p>Appearance form</p>,
}));
vi.mock("@/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      cli: {
        get: { queryOptions: () => ({ queryKey: ["cli"] }) },
        update: { mutationOptions: () => ({ mutationKey: ["cli-update"] }) },
      },
    },
  }),
}));
// Two components read through this module: the CLI form (key "cli") and the login
// provider table (any other key), so the query key decides which data comes back.
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey?: readonly unknown[] } = {}) =>
    queryKey?.[0] === "cli"
      ? {
          data: { appendix: "", logoUrl: "", darkLogoUrl: "", version: 1 },
          error: null,
          isPending: false,
        }
      : { data: mocks.loginProviders, error: null, isPending: false },
  useMutation: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

// The real shell resolves its own session and logos, which the install page's
// test render has no deployment secrets for.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));

import CliPage, { metadata as cliMetadata } from "../src/app/admin/cli/page";
import { AdminFrame } from "../src/app/_components/admin-frame";
import { FIXTURE_DEFINITION, FIXTURE_LABEL, FixtureBadge } from "../src/app/admin/fixture-badge";
import { LoginProvidersPage } from "../src/app/admin/login-providers/providers-page";
import InstallPage, {
  metadata as installMetadata,
  npmCommands,
  standaloneCommands,
} from "../src/app/install/page";
import { GET } from "../src/app/install.md/route";
import { WELDALL_CLIENT_ID, WELDALL_ISSUER } from "../src/server/oauth/constants";

const discoveryUrl = `${WELDALL_ISSUER}/.well-known/oauth-authorization-server`;

/** The rows the provider table renders; only the fields its columns read are set. */
const fixtureProvider = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "Development fixture",
  buttonLabel: "Development login",
  buttonColor: "#2563eb",
  sortOrder: 0,
  issuer: "https://dev-idp.seibert.localdev",
  tokenEndpointAuthMethod: "client_secret_basic",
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
  tokenEndpointAuthMethod: "client_secret_post",
  allowedEmailDomains: [],
  enabled: true,
  hasClientSecret: true,
  management: { type: "manual" },
};

describe("CLI page", () => {
  it("is named CLI in the tab, the heading and the sidebar", () => {
    expect(cliMetadata.title).toBe("CLI");
    const page = renderToStaticMarkup(<CliPage />);
    expect(page).toContain("<h1>CLI</h1>");

    const nav = renderToStaticMarkup(
      <AdminFrame>
        <p>page</p>
      </AdminFrame>,
    );
    const item = nav.match(/<a[^>]*href="\/admin\/cli"[^>]*>(.*?)<\/a>/)?.[1] ?? "";
    expect(item).toContain(">CLI<");
  });

  it("keeps the old name out of the page and the sidebar", () => {
    expect(renderToStaticMarkup(<CliPage />)).not.toContain("CLI appearance");
    expect(
      renderToStaticMarkup(
        <AdminFrame>
          <p>page</p>
        </AdminFrame>,
      ),
    ).not.toContain("CLI appearance");
  });

  it("links the install page the public header links", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain('href="/install"');
    expect(html).toContain("CLI install guide");
    // /install.md stays a route of its own; the admin page links the page a reader can read.
    expect(html).not.toContain('href="/install.md"');
  });

  it("states the identity the CLI presents", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain("What the CLI needs");
    expect(html).not.toContain("What a client needs");
    expect(html).toContain("Issuer");
    expect(html).toContain(WELDALL_ISSUER);
    expect(html).toContain("Discovery document");
    expect(html).toContain(discoveryUrl);
    // The page means the CLI, so the bare words belong to the downstream client alone.
    expect(html).toContain(">CLI client ID<");
    expect(html).not.toContain(">Client ID<");
    expect(html).toContain(WELDALL_CLIENT_ID);
  });

  it("names the scopes the CLI client requests", () => {
    const text = renderToStaticMarkup(<CliPage />).replace(/<[^>]+>/g, "");
    expect(text).toContain("The CLI client requests five scopes");
    for (const scope of ["openid", "profile", "email", "offline_access", "weldall:scopes"])
      expect(text).toContain(scope);
    // The page claimed the login scope was held by every account; two of fifteen held it.
    expect(text).not.toContain("weldall:login");
    expect(text).not.toContain("every signed-in account holds");
  });

  it("does not contradict the command it prints", () => {
    const text = renderToStaticMarkup(<CliPage />).replace(/<[^>]+>/g, "");
    // The sentence sat above a command that carries the issuer, and denied typing an address.
    expect(text).not.toContain("do not type an address by hand");
    expect(text).toContain("paste the command as it stands");
    // S36: the noun a reader already knows, not a bare word the page never defines.
    expect(text).not.toContain("this deployment");
    expect(text).toContain("this Weldall installation");
  });

  it("separates the CLI client, the downstream client and the machine client", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain("Three clients, three objects");
    expect(html).toContain(">CLI client<");
    expect(html).toContain(">Downstream client<");
    expect(html).toContain(">Machine client<");
    expect(html).toContain("weldall-cli-at-&lt;resource&gt;");
    expect(html).toContain(
      "registered at the authorization server of that resource. It is the ID the resource issues to the CLI, not an ID the CLI presents here.",
    );
    // The machine client is the object that page owns, so the definition links to it.
    expect(html).toContain('href="/admin/machines"');
  });
});

describe("CLI settings form", () => {
  it("labels the appendix character counter instead of printing a bare fraction", async () => {
    const { CliSettings } = await vi.importActual<
      typeof import("../src/app/admin/cli/cli-settings")
    >("../src/app/admin/cli/cli-settings");

    const html = renderToStaticMarkup(<CliSettings />);
    expect(html).toContain("0 of 100,000 characters");
    expect(html).not.toContain("0/100000");
  });

  it("puts Save below the fields it saves, with the appendix under its own heading", async () => {
    const { CliSettings } = await vi.importActual<
      typeof import("../src/app/admin/cli/cli-settings")
    >("../src/app/admin/cli/cli-settings");

    const html = renderToStaticMarkup(<CliSettings />);
    const save = html.indexOf("Save");
    expect(html).toContain(">Appearance<");
    expect(html).toContain(">Appendix<");
    expect(save).toBeGreaterThan(html.indexOf("Logo URL (light mode)"));
    expect(save).toBeGreaterThan(html.indexOf("Logo URL (dark mode)"));
    expect(save).toBeGreaterThan(html.indexOf("CLI appendix"));
  });
});

describe("login providers page copy", () => {
  // login-providers-page.test.tsx is outside this slice, so the copy this slice adds to the same
  // component is asserted here rather than there.
  it("prints the total before the rows", () => {
    mocks.loginProviders = [fixtureProvider, productionProvider];
    const html = renderToStaticMarkup(<LoginProvidersPage />);
    expect(html).toContain("2 login providers in total.");
    expect(html.indexOf("2 login providers in total.")).toBeLessThan(html.indexOf("<tr"));
  });

  it("counts one provider in the singular", () => {
    mocks.loginProviders = [productionProvider];
    expect(renderToStaticMarkup(<LoginProvidersPage />)).toContain("1 login provider in total.");
  });

  it("defines Issuer, Bindings and Method beside the table", () => {
    mocks.loginProviders = [];
    const html = renderToStaticMarkup(<LoginProvidersPage />);
    const legend = html.slice(html.indexOf('aria-label="Login provider column legend"'));
    expect(legend).toContain(">Issuer<");
    expect(legend).toContain(">Bindings<");
    expect(legend).toContain(">Method<");
    // The acronym the page leans on is expanded once.
    expect(html).toContain("OIDC is OpenID Connect");
  });

  it("shows the method and the bindings each provider is configured with", () => {
    mocks.loginProviders = [fixtureProvider, productionProvider];
    const html = renderToStaticMarkup(<LoginProvidersPage />);
    expect(html).toContain(">Method<");
    expect(html).toContain(">Bindings<");
    expect(html).toContain("client_secret_basic");
    expect(html).toContain("client_secret_post");
    expect(html).toContain("example.com");
    // A provider that accepts every verified address says so instead of printing nothing.
    expect(html).toContain("Any verified address");
  });

  it("prints the one fixture definition, including that it is never in production", () => {
    mocks.loginProviders = [fixtureProvider];
    const html = renderToStaticMarkup(<LoginProvidersPage />);
    expect(html).toContain(FIXTURE_DEFINITION);
    expect(FIXTURE_DEFINITION).toContain("never in production");
    // One name for the marker everywhere it is printed, and the definition rides with it.
    expect(FIXTURE_LABEL).toBe("Test data");
    expect(renderToStaticMarkup(<FixtureBadge />)).toContain(FIXTURE_DEFINITION);
    expect(html).toContain('data-fixture="true"');
  });
});

describe("install page", () => {
  it("renders the install and login steps as a page", () => {
    expect(installMetadata.title).toBe("Install the CLI");
    const html = renderToStaticMarkup(<InstallPage />);
    expect(html).toContain("Install the Weldall CLI");
    expect(html).toContain(`weldall config set-issuer ${WELDALL_ISSUER}`);
    expect(html).toContain("weldall login");
  });

  it("serves the same commands as the agent-readable markdown", async () => {
    const guide = await GET().text();
    for (const command of [...npmCommands, ...standaloneCommands]) {
      expect(guide).toContain(command);
    }
  });
});
