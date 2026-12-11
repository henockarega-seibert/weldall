import { Badge } from "@astryxdesign/core/Badge";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditEventDto } from "../src/lib/audit";
import type { AssignmentDto } from "../src/server/admin/service";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
  listUsers: vi.fn(),
  listResources: vi.fn(),
  listMachineClients: vi.fn(),
  listConnections: vi.fn(),
  listAuditEvents: vi.fn(),
  loginProviders: vi.fn(),
  groupProviders: vi.fn(),
  groupAssignments: vi.fn(),
  scopeAssignments: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("@/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        assignments: { list: { queryOptions: () => queryOptions("assignments") } },
        auditEvents: { list: { queryOptions: () => queryOptions("auditEvents") } },
        scopes: { options: { queryOptions: () => queryOptions("scopeOptions") } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));
vi.mock("@/server/admin/service", () => ({
  listUsers: mocks.listUsers,
  listResources: mocks.listResources,
}));
vi.mock("@/server/machines/service", () => ({ listMachineClients: mocks.listMachineClients }));
vi.mock("@/server/connectors/core/connections", () => ({
  listConnections: mocks.listConnections,
}));
vi.mock("@/server/audit/service", () => ({ listAuditEvents: mocks.listAuditEvents }));
vi.mock("@weldall/db", () => ({
  db: {
    loginProvider: { findMany: mocks.loginProviders },
    groupProvider: { findMany: mocks.groupProviders },
    groupScopeAssignment: { findMany: mocks.groupAssignments },
    emailScopeAssignment: { findMany: mocks.scopeAssignments },
  },
}));

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";
import { AssignmentsTable } from "../src/app/admin/assignments/assignments-table";
import {
  FIXTURE_LABEL,
  FIXTURE_REASON,
  FixtureBadge,
  isFixtureEmail,
} from "../src/app/admin/fixture-badge";
import AdminIndex from "../src/app/admin/page";

/** One state for both tables: each reads the keys it needs and ignores the rest. */
const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  subject: "",
  q: "",
  page: 1,
  sort: [{ id: "occurredAt", desc: true }],
};

/** The login provider the fixture seed installs: switched on, validated, and local. */
const fixtureProvider = {
  enabled: true,
  encryptedClientSecret: "sealed",
  validatedAt: new Date("2026-01-01T00:00:00.000Z"),
  issuer: "https://identity.seibert.localdev",
  allowedEmailDomains: [],
};

function assignment(email: string): AssignmentDto {
  return {
    id: `assignment-${email}`,
    email,
    scopes: ["expenses:read"],
    version: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    management: { type: "manual" },
  };
}

function auditEvent(overrides: Partial<AuditEventDto> = {}): AuditEventDto {
  return {
    id: "audit-1",
    schemaVersion: 1,
    eventType: "id_jag.issued",
    occurredAt: "2026-12-12T09:14:00.000Z",
    actorType: "user",
    actorId: "user-1",
    actorEmail: "ops@seibert.example",
    clientId: "weldall-cli",
    requestId: "request-1",
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: "resource",
    subjectId: "https://expenses.seibert.example",
    metadata: {},
    ...overrides,
  };
}

/** The text a reader sees: the text nodes only, so an aria-label is not counted twice. */
function visibleText(html: string): string {
  return textNodes(html).join(" ");
}

/** One entry per text node, so a marker split into a badge plus a fragment shows up as two. */
function textNodes(html: string): string[] {
  return [...html.matchAll(/>([^<>]+)</g)].map((match) => (match[1] ?? "").trim()).filter(Boolean);
}

/** One table row's markup, found by the address it names, so a marker can be placed per row. */
function rowContaining(html: string, text: string): string {
  const row = html.split("<tr").find((part) => part.includes(text));
  if (!row) throw new Error(`No table row names ${text}.`);
  return row;
}

/**
 * The assignments table asks for its scope catalog before it asks for rows, so a test sets the row
 * payload and the catalog answers empty; one shared return value would answer both questions.
 */
function setRows(result: unknown) {
  mocks.useQuery.mockImplementation((options: { key?: string }) =>
    options.key === "scopeOptions" ? { data: [], isPending: false, error: null } : result,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  setRows({ data: { items: [], total: 0 }, isPending: false, error: null });
  mocks.listUsers.mockResolvedValue({ items: [], total: 0 });
  mocks.listResources.mockResolvedValue({ items: [], total: 0 });
  mocks.listMachineClients.mockResolvedValue([]);
  mocks.listConnections.mockResolvedValue([]);
  mocks.listAuditEvents.mockResolvedValue({ items: [], total: 0 });
  mocks.loginProviders.mockResolvedValue([]);
  mocks.groupProviders.mockResolvedValue([]);
  mocks.groupAssignments.mockResolvedValue([]);
  mocks.scopeAssignments.mockResolvedValue([]);
});

describe("fixture marker", () => {
  it("states its words once, in one style, beside what it marks", () => {
    const html = renderToStaticMarkup(<FixtureBadge />);

    // One badge carries the whole marker. A badge plus a text fragment reads as two columns, not
    // as one marker, and the two halves are set in different type styles.
    expect(html).toContain(renderToStaticMarkup(<Badge label={FIXTURE_LABEL} variant="neutral" />));
    expect(html).not.toContain(renderToStaticMarkup(<Badge label="Test" variant="neutral" />));
    expect(textNodes(html)).toEqual([FIXTURE_LABEL]);
    expect(FIXTURE_LABEL).toBe("Test data");
    expect(FIXTURE_REASON).toBe("test data");
    expect(html).toContain('data-fixture="true"');
  });

  it("marks an address the fixture seed owns and no other address", () => {
    expect(isFixtureEmail("alice@example.com")).toBe(true);
    expect(isFixtureEmail("  Carol@Example.COM ")).toBe(true);
    expect(isFixtureEmail("ops@seibert.example")).toBe(false);
    expect(isFixtureEmail("bob@sub.example.com")).toBe(false);
    expect(isFixtureEmail(null)).toBe(false);
    expect(isFixtureEmail(undefined)).toBe(false);
  });
});

describe("access chain fixture marker", () => {
  it("marks a fixture step once and states the step's state only once", async () => {
    mocks.loginProviders.mockResolvedValue([fixtureProvider]);
    mocks.scopeAssignments.mockResolvedValue([
      { normalizedEmail: "alice@example.com" },
      { normalizedEmail: "carol@example.com" },
      { normalizedEmail: "dave@example.com" },
    ]);

    const html = renderToStaticMarkup(await AdminIndex());
    const row = visibleText(
      html.split("<li>").find((part) => part.includes("/admin/login-providers"))!,
    );

    expect(row).toContain("Login providers");
    expect(row).toContain("who signs in");
    expect(row).toContain("Test data");
    expect(row).toContain("1 fixture configured");
    // The badge says the state word; a second copy of it beside the badge is the doubling this removes.
    expect(row).not.toMatch(/Test\s+Test/);
    expect(row.match(/\bTest\b/g)).toHaveLength(1);
    expect(html.match(/data-fixture="true"/g)).toHaveLength(2);
  });

  it("keeps the marker's words in the step's accessible name", async () => {
    mocks.loginProviders.mockResolvedValue([fixtureProvider]);
    mocks.scopeAssignments.mockResolvedValue([{ normalizedEmail: "alice@example.com" }]);

    const html = renderToStaticMarkup(await AdminIndex());

    expect(html).toContain('aria-label="Login providers, Test, 1 fixture configured, test data"');
    expect(html).toContain('aria-label="Scope assignments, Test, 1 fixture address, test data"');
  });

  it("leaves a production step unmarked and still states its state in words", async () => {
    mocks.loginProviders.mockResolvedValue([
      { ...fixtureProvider, issuer: "https://identity.seibert.example" },
    ]);
    mocks.scopeAssignments.mockResolvedValue([{ normalizedEmail: "ops@seibert.example" }]);

    const html = renderToStaticMarkup(await AdminIndex());

    expect(html).not.toContain('data-fixture="true"');
    expect(html).not.toMatch(/test data/iu);
    expect(visibleText(html)).toContain("Done");
    expect(visibleText(html)).toContain("1 configured");
  });
});

describe("scope assignments fixture marker", () => {
  it("marks the fixture address's row and leaves the production row unmarked", () => {
    setRows({
      data: {
        items: [assignment("alice@example.com"), assignment("ops@seibert.example")],
        total: 2,
      },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(<AssignmentsTable />);

    expect(rowContaining(html, "alice@example.com")).toContain('data-fixture="true"');
    expect(visibleText(rowContaining(html, "alice@example.com"))).toContain("Test data");
    expect(rowContaining(html, "ops@seibert.example")).not.toContain("data-fixture");
    // The marker adds a label; the row keeps its address, its scopes and its edit link.
    const fixtureRow = rowContaining(html, "alice@example.com");
    expect(fixtureRow).toContain("alice@example.com");
    expect(fixtureRow).toContain("expenses:read");
    expect(fixtureRow).toContain('aria-label="Edit alice@example.com"');
  });
});

describe("audit fixture marker", () => {
  it("marks a fixture actor's row and leaves the production row unmarked", () => {
    setRows({
      data: {
        items: [
          auditEvent({ actorEmail: "alice@example.com" }),
          auditEvent({ id: "audit-2", actorEmail: "ops@seibert.example" }),
        ],
        total: 2,
      },
      isPending: false,
      error: null,
    });

    const html = renderToStaticMarkup(<AuditEventsTable />);
    const fixtureRow = rowContaining(html, "alice@example.com");

    expect(fixtureRow).toContain('data-fixture="true"');
    expect(visibleText(fixtureRow)).toContain("Test data");
    expect(rowContaining(html, "ops@seibert.example")).not.toContain("data-fixture");
    // The marker adds a label; the row keeps its actor, its type and its click target.
    expect(fixtureRow).toContain("alice@example.com");
    expect(fixtureRow).toContain("ID-JAG issued");
    expect(fixtureRow).toContain('data-clickable="true"');
  });
});
