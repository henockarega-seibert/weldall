import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineClientDto } from "../src/server/machines/service";

const mocks = vi.hoisted(() => ({
  machine: undefined as MachineClientDto | undefined,
  getSession: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  usePathname: () => "/admin/machines/machine-1",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@weldall/db", () => ({
  STATISTICS_SCOPE_KEY: "weldall:statistics",
  db: {
    emailScopeAssignment: { findMany: async () => [] },
    user: { findMany: async () => [] },
  },
}));
vi.mock("@/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  requireAdminUser: mocks.requireAdminUser,
  countVerifiedAdminEmails: () => 0,
}));
// The real shell resolves its own session and logos; these pages are what this file checks.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">{children}</div>
  ),
}));
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  HerocrumbsTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
  queueOperationSuccess: vi.fn(),
}));
// The appendix form is a client page with its own query client; the copy this file checks sits
// above it, on the page itself.
vi.mock("../src/app/admin/cli/cli-settings", () => ({
  CliSettings: () => <p>Appearance form</p>,
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      machineClients: {
        list: { queryFilter: () => ({}), queryOptions: () => ({ queryKey: ["machines"] }) },
        get: { queryKey: () => [], queryOptions: () => ({ queryKey: ["machine"] }) },
        accessOptions: { queryOptions: () => ({ queryKey: ["access-options"] }) },
        create: { mutationOptions: () => ({}) },
        update: { mutationOptions: () => ({}) },
        registerKey: { mutationOptions: () => ({}) },
        revokeKey: { mutationOptions: () => ({}) },
        replaceAccess: { mutationOptions: () => ({}) },
      },
      cli: {
        get: { queryOptions: () => ({ queryKey: ["cli"] }) },
        update: { mutationOptions: () => ({ mutationKey: ["cli-update"] }) },
      },
    },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: { queryKey: readonly unknown[]; initialData?: unknown }) => {
    if (options.queryKey[0] === "machine")
      return { data: mocks.machine ?? options.initialData, error: null, isPending: false };
    if (options.queryKey[0] === "machine-token-events")
      return { data: { items: [], total: 0 }, error: null, isPending: false };
    if (options.queryKey[0] === "access-options")
      return { data: { resources: [], scopes: [] }, error: null, isPending: false };
    return { data: { appendix: "", logoUrl: "", darkLogoUrl: "", version: 1 }, error: null };
  },
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn() }),
  useQueryClient: () => ({
    fetchQuery: vi.fn(),
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
  }),
}));

import {
  AccessDeniedNotice,
  PREVIEW_REQUESTER,
  REQUEST_RECIPIENT,
} from "../src/app/access-denied/page";
import CliPage from "../src/app/admin/cli/page";
import { FIXTURE_LABEL, isFixtureEmail } from "../src/app/admin/fixture-badge";
import {
  MACHINE_AUTHENTICATION_DOCS_URL,
  MACHINE_TOKEN_FLOW,
  MachineDetail,
} from "../src/app/admin/machines/machine-detail";

const administrator = "admin@example.com";
const viewer = "sam@example.com";

/** The machine record the page already read; only the fields it prints are set. */
const machineFixture: MachineClientDto = {
  id: "machine-1",
  clientId: "dev-expenses-reader",
  name: "Development expenses reader",
  enabled: true,
  deactivatedAt: null,
  version: 1,
  createdAt: "2026-01-05T09:00:00.000Z",
  updatedAt: "2026-01-05T09:00:00.000Z",
  management: { type: "manual" },
  keys: [],
  access: {
    resourceIds: [],
    resources: [],
    scopeIds: [],
    scopeKeys: [],
  },
};

beforeEach(() => {
  mocks.machine = machineFixture;
  mocks.getSession.mockReset().mockResolvedValue(null);
  mocks.redirect.mockReset();
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
});

describe("machine page token flow", () => {
  it("says in one paragraph how a machine obtains a token", () => {
    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);
    const paragraph = html.slice(html.indexOf(MACHINE_TOKEN_FLOW));

    expect(MACHINE_TOKEN_FLOW).toContain("OAuth 2.0 client credentials grant");
    expect(MACHINE_TOKEN_FLOW).toContain("private_key_jwt");
    expect(MACHINE_TOKEN_FLOW).toContain("five-minute access token");
    expect(MACHINE_TOKEN_FLOW).toContain("no refresh token");
    // One paragraph, printed once: the flow is not restated in a second block.
    expect(html.split(MACHINE_TOKEN_FLOW).length - 1).toBe(1);
    expect(paragraph).toContain("token endpoint");
  });

  it("links the guide that carries the full flow", () => {
    const html = renderToStaticMarkup(<MachineDetail machineId="machine-1" />);

    expect(MACHINE_AUTHENTICATION_DOCS_URL).toBe("https://docs.weldall.ai/machine-authentication/");
    expect(html).toContain(`href="${MACHINE_AUTHENTICATION_DOCS_URL}"`);
    expect(html).toContain("Read the machine authentication guide.");
  });

  it("states the flow on the register view too, before any key exists", () => {
    mocks.machine = undefined;
    const html = renderToStaticMarkup(<MachineDetail machineId={null} />);

    expect(html).toContain("Register machine");
    expect(html).toContain(MACHINE_TOKEN_FLOW);
  });
});

describe("access request recipient", () => {
  it("names the recipient who can grant the scope and says no queue records the request", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall={false} scopeKey="weldall:administer" />,
    );

    expect(REQUEST_RECIPIENT).toContain("person who can open scope assignments");
    expect(REQUEST_RECIPIENT).toContain("keeps no request queue");
    expect(REQUEST_RECIPIENT).toContain("your browser remembers that you asked");
    expect(html).toContain(REQUEST_RECIPIENT);
    // The sentence still names the reader, because they are the one asking for the scope.
    expect(html).toContain(`to ${viewer} so I can open /admin.`);
  });

  it("keeps the administrator scope key out of a statistics denial", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall={false} scopeKey="weldall:statistics" />,
    );

    expect(html).toContain("weldall:statistics");
    expect(html).not.toContain("weldall:administer");
  });

  it("names the sender in the preview sample instead of the administrator reading it", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice
        email={administrator}
        freshInstall={false}
        scopeKey="weldall:administer"
        preview
      />,
    );

    expect(html).toContain(`to ${PREVIEW_REQUESTER} so I can open /admin.`);
    expect(html).not.toContain(`to ${administrator} so I can open /admin.`);
    // The administrator's own address still names who is signed in, above the sample.
    expect(html).toContain(`Signed in as ${administrator}`);
  });

  it("offers no request to send to a reader who can grant the scope", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice
        email={viewer}
        freshInstall={false}
        scopeKey="weldall:administer"
        canGrant
      />,
    );

    expect(html).toContain("Grant weldall:administer in scope assignments");
    expect(html).not.toContain(REQUEST_RECIPIENT);
  });

  it("offers no request while the installation has no administrator", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall scopeKey="weldall:administer" />,
    );

    expect(html).toContain("no administrator yet");
    expect(html).not.toContain(REQUEST_RECIPIENT);
  });
});

describe("CLI appendix and session copy", () => {
  const html = () => renderToStaticMarkup(<CliPage />);

  it("says what the appendix is for and where the CLI prints it", () => {
    const page = html();

    expect(page).toContain("organization-wide instruction text");
    expect(page).toContain("/api/me/cli");
    expect(page).toContain("Organization instructions in its help header");
    expect(page).toContain("100,000-character limit covers");
  });

  it("states the session lifetime and how to end it", () => {
    const page = html();

    expect(page).toContain("one-hour access token");
    expect(page).toContain("30-day refresh token");
    expect(page).toContain("weldall logout");
  });

  it("keeps the appendix copy beside the field it explains", () => {
    const page = html();
    const section = page.indexOf("Session and appendix");

    expect(section).toBeGreaterThan(page.indexOf("Three clients, three objects"));
    expect(page.indexOf("organization-wide instruction text")).toBeGreaterThan(section);
    expect(page.indexOf("Appearance form")).toBeGreaterThan(
      page.indexOf("organization-wide instruction text"),
    );
  });
});

const SEED = readFileSync(
  new URL("../../../packages/db/prisma/seed.dev.ts", import.meta.url),
  "utf8",
);

/** The object literals of one `const xDefinitions = [ … ];` block, one string per entry. */
function definitionEntries(name: string, end: string): string[] {
  const start = SEED.indexOf(`const ${name} = [`);
  const stop = SEED.indexOf(end, start);
  if (start < 0 || stop < 0) throw new Error(`The seed has no ${name} block.`);
  return SEED.slice(start, stop)
    .split("\n    {\n")
    .slice(1)
    .map((entry) => entry.split("\n    },\n")[0] ?? "");
}

/** One string field of a definition entry. */
function field(entry: string, name: string): string {
  return entry.match(new RegExp(`${name}: "([^"]+)"`))?.[1] ?? "";
}

describe("seeded connector and connection fixtures", () => {
  // The seed runs on import, so the rows are read from the source that writes them.
  const connectors = definitionEntries("connectorDefinitions", "\n  ] as const;");
  const connections = definitionEntries("connectionDefinitions", "\n  ];");

  it("creates every seeded connector row as the development seed", () => {
    expect(SEED).toContain('const actor = "development-seed"');
    expect(connectors).toHaveLength(3);
    for (const entry of connectors) expect(field(entry, "id")).toMatch(/^dev-connector-/);

    const write = SEED.slice(SEED.indexOf("db.connector.upsert"));
    expect(write.slice(0, write.indexOf("update: {"))).toContain("createdBy: actor");
    expect(write.slice(0, write.indexOf("});"))).toContain("updatedBy: actor");
  });

  it("keeps every seeded connection row on the reserved fixture domain", () => {
    expect(connections).toHaveLength(3);
    for (const entry of connections) {
      expect(field(entry, "id")).toMatch(/^dev-connection-/);
      // The account is what the connections table prints, and the badge reads the same predicate.
      expect(isFixtureEmail(field(entry, "accountName"))).toBe(true);
    }
    expect(FIXTURE_LABEL).toBe("Test data");
  });
});
