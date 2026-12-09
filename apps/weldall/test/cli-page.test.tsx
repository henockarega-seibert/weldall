import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: { current: "/admin/cli" } }));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname.current }));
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
// below check the frame, and the last block renders the real form through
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
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: { appendix: "", logoUrl: "", darkLogoUrl: "", version: 1 },
    error: null,
    isPending: false,
  }),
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
import InstallPage, {
  metadata as installMetadata,
  npmCommands,
  standaloneCommands,
} from "../src/app/install/page";
import { GET } from "../src/app/install.md/route";
import { WELDALL_CLIENT_ID, WELDALL_ISSUER } from "../src/server/oauth/constants";

const discoveryUrl = `${WELDALL_ISSUER}/.well-known/oauth-authorization-server`;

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

  it("links to the install guide as a rendered page", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain('href="/install"');
    expect(html).toContain("CLI install guide");
    expect(html).not.toContain("/install.md");
  });

  it("states the identity a client presents", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain("What a client needs");
    expect(html).toContain("Issuer");
    expect(html).toContain(WELDALL_ISSUER);
    expect(html).toContain("Discovery document");
    expect(html).toContain(discoveryUrl);
    // The same casing the machine clients page prints.
    expect(html).toContain(">Client ID<");
    expect(html).not.toContain(">Client id<");
    expect(html).toContain(WELDALL_CLIENT_ID);
  });

  it("relates the per-resource client ids to the CLI client", () => {
    const html = renderToStaticMarkup(<CliPage />);
    expect(html).toContain("The CLI signs in with");
    expect(html).toContain("weldall-cli-at-&lt;resource&gt;");
    expect(html).toContain(
      "id, registered at the authorization server of that resource as its downstream client ID, so the two are not interchangeable.",
    );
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
