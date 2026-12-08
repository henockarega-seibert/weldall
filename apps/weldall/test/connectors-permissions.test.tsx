import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ManagedConfiguration } from "../src/app/admin/connectors/configuration-page";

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

const connector = (id: string, config: Record<string, unknown>) => ({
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
  secretConfigured: true,
});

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
