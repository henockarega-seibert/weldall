import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectorAudience,
  ManagedConfiguration,
} from "../src/app/admin/connectors/configuration-page";
import { canAccessConnector } from "../src/server/connectors/access";

const mocks = vi.hoisted(() => ({ connectors: [] as unknown[] }));

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === "scopes" ? [] : { connectors: mocks.connectors },
    isPending: false,
    isError: false,
  }),
  useMutation: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({
    admin: {
      managed: {
        configuration: {
          queryOptions: () => ({ queryKey: ["configuration"] }),
          queryKey: () => [],
        },
        connections: { queryKey: () => [] },
        connection: { queryKey: () => [] },
        deleteConnector: { mutationOptions: () => ({}) },
      },
      scopes: { options: { queryOptions: () => ({ queryKey: ["scopes"] }) } },
    },
  }),
}));
vi.mock("../src/app/_components/use-operation-toast", () => ({
  useOperationToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(() => {
  mocks.connectors = [];
});

const connector = (id: string, config: Record<string, unknown>, secretConfigured = true) => ({
  id,
  version: 1,
  config: {
    enabled: true,
    envelopeProvider: "LOCAL_ENV",
    requiredScopes: [],
    ...config,
  },
  capabilities: ["http"],
  staticProvisioning: false,
  managed: false,
  secretConfigured,
});

/** The verdict startConnection enforces: does an actor holding these Weldall scopes get in? */
function admitted(requiredScopes: readonly string[], actorScopes: readonly string[]) {
  return canAccessConnector({
    connector: { requiredScopes: requiredScopes.map((key) => ({ scope: { key } })) },
    actor: { scopeKeys: actorScopes },
  });
}

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The Audience cell of every row, keyed by the connector name in that row's first cell. */
function audienceByConnector(html: string) {
  const column = [...html.matchAll(/<th\b([^>]*)>/g)].findIndex((match) =>
    (match[1] ?? "").includes('aria-label="Audience"'),
  );
  if (column < 0) throw new Error("no Audience column");
  return new Map(
    [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((row) => [
        ...(row[1] ?? "").matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/g),
      ])
      .filter((cells) => cells.length > 1 && /scope="row"/.test(cells[0]?.[0] ?? ""))
      .map((cells) => [text(cells[0]?.[1] ?? ""), text(cells[column]?.[1] ?? "")] as const),
  );
}

/** Visible text of the one table row whose Connector cell names this connector. */
function rowText(html: string, name: string) {
  const row = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((match) => text(match[1] ?? ""))
    .find((candidate) => candidate.includes(name));
  if (row === undefined) throw new Error(`no row for ${name}`);
  return row;
}

const googleProvider = { clientId: "client", allowedScopes: [], defaultScopes: [] };

describe("connector permissions column", () => {
  it("names every allowed permission instead of showing a count", () => {
    mocks.connectors = [
      connector("connector-google", {
        key: "workspace",
        name: "Google Workspace",
        type: "google",
        provider: {
          clientId: "client",
          allowedScopes: [
            "https://www.googleapis.com/auth/gmail.readonly",
            "vendor:custom-permission",
          ],
          defaultScopes: [],
        },
      }),
      connector("connector-jira", {
        key: "jira",
        name: "Atlassian Cloud",
        type: "atlassian",
        provider: {
          clientId: "client",
          grantType: "resource",
          products: ["jira"],
          allowedCloudIds: [],
          allowedScopes: ["read:jira-work", "delete:async-task:jira"],
          defaultScopes: [],
        },
      }),
      connector("connector-mcp", {
        key: "atlassian-mcp",
        name: "Atlassian MCP",
        type: "atlassian-mcp",
        envelopeProvider: "OPENBAO",
        provider: { allowedScopes: ["read:jira:agent-interface"], defaultScopes: [] },
      }),
    ];
    const html = renderToStaticMarkup(<ManagedConfiguration />);
    expect(html).toContain("Permissions");
    expect(html).toContain("Read your mail");
    expect(html).toContain("vendor:custom-permission");
    expect(html).toContain("View Jira issue data");
    expect(html).toContain("delete:async-task:jira (granular)");
    expect(html).toContain("read:jira:agent-interface");
    expect(html).not.toMatch(/\d+ allowed/);
  });
  it("says so when a draft connector allows no permission", () => {
    mocks.connectors = [
      connector("connector-microsoft", {
        key: "microsoft",
        name: "Microsoft 365",
        type: "microsoft",
        enabled: false,
        provider: { clientId: "client", allowedScopes: [], defaultScopes: [] },
      }),
    ];
    const html = renderToStaticMarkup(<ManagedConfiguration />);
    expect(html).toContain("None allowed");
    expect(html).not.toMatch(/\d+ allowed/);
  });
});

describe("connector audience", () => {
  it("keeps the enforcing predicate permission-gated, so no row can promise more than it allows", () => {
    const mail = ["weldall:mail:send"];
    expect(admitted([], [])).toBe(true);
    expect(admitted(mail, [])).toBe(false);
    expect(admitted(mail, ["weldall:calendar:read"])).toBe(false);
    expect(admitted(mail, mail)).toBe(true);
    expect(admitted(mail, ["weldall:calendar:read", "weldall:mail:send"])).toBe(true);
    expect(admitted(["weldall:calendar:read", "weldall:mail:send"], mail)).toBe(false);
  });

  it("prints the verdict the predicate reaches for a caller holding no Weldall scope", () => {
    const rows = [
      // Provider permissions are not the audience: only the Weldall scopes the connector requires
      // gate it, so this row is open to everyone signed in and says so.
      {
        name: "Open connector",
        requiredScopes: [] as string[],
        provider: {
          clientId: "client",
          allowedScopes: ["https://www.googleapis.com/auth/gmail.readonly"],
          defaultScopes: [],
        },
      },
      { name: "Mail connector", requiredScopes: ["weldall:mail:send"], provider: googleProvider },
      {
        name: "Pair connector",
        requiredScopes: ["weldall:calendar:read", "weldall:mail:send"],
        provider: googleProvider,
      },
    ];
    mocks.connectors = rows.map(({ name, requiredScopes, provider }) =>
      connector(name, { key: name, name, type: "google", requiredScopes, provider }),
    );
    const cells = audienceByConnector(renderToStaticMarkup(<ManagedConfiguration />));

    expect(cells.size).toBe(rows.length);
    for (const { name, requiredScopes } of rows) {
      const openToEveryone = admitted(requiredScopes, []);
      expect(openToEveryone).toBe(requiredScopes.length === 0);
      expect(cells.get(name)).toBe(
        openToEveryone
          ? "Everyone signed in"
          : `Anyone holding ${requiredScopes.join(", ")} can use it`,
      );
    }
  });

  it("never prints 'Everyone signed in' for a connector the predicate gates", () => {
    mocks.connectors = [
      connector("connector-mail", {
        key: "mail",
        name: "Mail connector",
        type: "google",
        requiredScopes: ["weldall:mail:send"],
        provider: googleProvider,
      }),
    ];
    const cells = audienceByConnector(renderToStaticMarkup(<ManagedConfiguration />));
    expect(cells.get("Mail connector")).toBe("Anyone holding weldall:mail:send can use it");
    expect([...cells.values()].join(" ")).not.toContain("Everyone signed in");
  });

  it("states the holder count only where a required set exists to count", () => {
    expect(connectorAudience({ requiredScopes: [], holders: 0 })).toBe("Everyone signed in");
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"], holders: 1 })).toBe(
      "Anyone holding weldall:mail:send can use it (1 person)",
    );
  });
});

describe("client secret cause", () => {
  it("states a missing client secret only on a row that requires one and has none", () => {
    mocks.connectors = [
      connector(
        "connector-stored",
        {
          key: "stored",
          name: "Mailbox connector, secret stored",
          type: "google",
          enabled: false,
          provider: googleProvider,
        },
        true,
      ),
      connector(
        "connector-missing",
        {
          key: "missing",
          name: "Mailbox connector, no secret",
          type: "google",
          enabled: false,
          provider: googleProvider,
        },
        false,
      ),
      connector(
        "connector-registration",
        {
          key: "registration",
          name: "Registration connector",
          type: "atlassian-mcp",
          enabled: false,
          envelopeProvider: "OPENBAO",
          provider: { allowedScopes: ["read:jira:agent-interface"], defaultScopes: [] },
        },
        false,
      ),
    ];
    const html = renderToStaticMarkup(<ManagedConfiguration />);

    // A row that requires a client secret and stores one is off because an administrator said so.
    const stored = rowText(html, "Mailbox connector, secret stored");
    expect(stored).toContain("Switched off by an administrator.");
    expect(stored).not.toContain("No client secret is stored.");

    // The sentence stays where it is true: a provider that needs a secret and has none.
    expect(rowText(html, "Mailbox connector, no secret")).toContain("No client secret is stored.");

    // A provider that needs no client secret is switched off, not short of a secret.
    const registration = rowText(html, "Registration connector");
    expect(registration).toContain("Switched off by an administrator.");
    expect(registration).toContain("Not required");
    expect(registration).not.toContain("No client secret is stored.");
  });
});
