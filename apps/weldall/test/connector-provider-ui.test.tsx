import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EnvelopeProviderField } from "../src/app/admin/connectors/envelope-provider-field";
import {
  connectorAudience,
  ManagedConfiguration,
} from "../src/app/admin/connectors/configuration-page";

// Render the selector contract as native HTML so every option is inspectable without a portal.
vi.mock("@astryxdesign/core/Selector", () => ({
  Selector: ({
    label,
    isDisabled,
    value,
    options,
  }: {
    label: string;
    isDisabled: boolean;
    value: string;
    options: { value: string; label: string; disabled?: boolean }[];
  }) => (
    <select aria-label={label} disabled={isDisabled} defaultValue={value}>
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}));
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

const connector = (id: string, name: string, requiredScopes: string[]) => ({
  id,
  version: 1,
  config: {
    key: id,
    name,
    type: "google",
    enabled: true,
    envelopeProvider: "LOCAL_ENV",
    requiredScopes,
    provider: {
      clientId: "client",
      allowedScopes: ["https://www.googleapis.com/auth/gmail.readonly"],
      defaultScopes: [],
    },
  },
  capabilities: ["http"],
  staticProvisioning: false,
  managed: false,
  secretConfigured: true,
});

/** Rows for one permission-gated connector and one that requires no permission. */
function renderConnectors() {
  mocks.connectors = [
    connector("connector-mail", "Support mailbox connector", ["weldall:mail:send"]),
    connector("connector-calendar", "Calendar sandbox", []),
  ];
  return renderToStaticMarkup(<ManagedConfiguration />);
}

/** Visible text of the Audience column, one entry per row, in render order. */
function audienceCells(html: string) {
  const audienceColumn = [...html.matchAll(/<th\b([^>]*)>/g)].findIndex((match) =>
    (match[1] ?? "").includes('aria-label="Audience"'),
  );
  if (audienceColumn < 0) throw new Error("no Audience column");
  return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((row) => [...(row[1] ?? "").matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)])
    .filter((cells) => cells.length > 1)
    .map((cells) => text(cells[audienceColumn]?.[1] ?? ""));
}

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function regionAttributes(html: string) {
  const attributes = [...html.matchAll(/<div\b([^>]*)>/g)]
    .map((match) => match[1] ?? "")
    .find((candidate) => candidate.includes('role="region"'));
  if (attributes === undefined) throw new Error("no table region");
  return (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1];
}

describe("envelope provider selector", () => {
  it("offers both providers without deployment configuration", () => {
    const html = renderToStaticMarkup(<EnvelopeProviderField existing={false} value="LOCAL_ENV" />);
    expect(html).toContain('value="LOCAL_ENV" selected=""');
    expect(html).toContain('value="OPENBAO"');
    expect(html).not.toContain('value="OPENBAO" disabled');
    expect(html).not.toContain("Upcoming");
    expect(html).not.toContain('<select aria-label="Envelope provider" disabled');
  });
  it("shows the selected provider read-only on edit", () => {
    const html = renderToStaticMarkup(<EnvelopeProviderField existing value="OPENBAO" />);
    expect(html).toContain('<select aria-label="Envelope provider" disabled=""');
    expect(html).toContain('value="OPENBAO" selected=""');
  });
});

describe("connector audience", () => {
  it("prints the permission set a gated connector requires and who is signed in for an ungated one", () => {
    const html = renderConnectors();
    expect(html).toContain('aria-label="Audience"');
    // The table sorts by connector name, so the two audiences are compared as a set.
    expect(audienceCells(html).sort()).toEqual([
      "Anyone holding weldall:mail:send can use it",
      "Everyone signed in",
    ]);
    expect(html).not.toContain("All users");
    expect(html).not.toMatch(/\d+ required/);
  });

  it("states the number of people holding the required set when the count is available", () => {
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"], holders: 3 })).toBe(
      "Anyone holding weldall:mail:send can use it (3 people)",
    );
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"], holders: 1 })).toBe(
      "Anyone holding weldall:mail:send can use it (1 person)",
    );
    expect(connectorAudience({ requiredScopes: ["weldall:mail:send"] })).toBe(
      "Anyone holding weldall:mail:send can use it",
    );
    expect(connectorAudience({ requiredScopes: [], holders: 0 })).toBe("Everyone signed in");
  });
});

describe("connectors table name", () => {
  it("wraps the table in the shared named region and announces the row count", () => {
    const html = renderConnectors();
    const region = regionAttributes(html);

    expect(region("role")).toBe("region");
    expect(region("aria-label")).toBe("Connectors table");
    expect(region("tabindex")).toBe("0");
    expect(html).toMatch(/<table[^>]*aria-label="Connectors table"/);
    expect(html).not.toContain('role="group" aria-label="Connectors table"');
    const status = /role="status"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
    expect(text(status)).toBe("2 connectors in total.");
  });
});
