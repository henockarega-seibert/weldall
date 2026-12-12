import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

// The table reads its rows from the list query and its filters from the URL, so those two are the
// only inputs replaced here: every assertion below is on the markup the component writes.
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("../src/trpc/react", () => ({
  useTRPC: () => ({ admin: { auditEvents: { list: { queryOptions: () => ({}) } } } }),
}));
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));

import { AuditEventsTable } from "../src/app/admin/audit/audit-events-table";

const noQueryState = {
  from: "",
  to: "",
  eventType: "",
  outcome: "",
  actorEmail: "",
  subject: "",
  page: 1,
  sort: [{ id: "occurredAt", desc: true }],
};

const storedKeyId = "cmxg2rcdd0008n401i10csvyk";
const machineKid = "dev-m2m-e2e";
const audience = "https://expenses.seibert.localdev/api";
const issuedAt = "2026-12-11T07:00:00.000Z";

function auditEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: "audit-1",
    schemaVersion: 1,
    eventType: "skill.created",
    occurredAt: issuedAt,
    actorType: "user",
    actorId: "user-1",
    actorEmail: "alice@example.com",
    clientId: null,
    requestId: "request-1",
    correlationId: null,
    outcome: "success",
    reasonCode: null,
    subjectType: "skill",
    subjectId: "cmxg2rcdd0005n401i10csvyk",
    metadata: { slug: "expense-helper" },
    subjectLabel: "expense-helper",
    ...overrides,
  };
}

/** A machine key row: the row's own credential is the key it registers. */
function keyRow(overrides: Record<string, unknown> = {}) {
  return auditEvent({
    id: "audit-key",
    eventType: "machine_key.registered",
    actorType: "machine",
    actorId: "dev-expenses-reader",
    actorEmail: null,
    clientId: "dev-expenses-reader",
    subjectType: "machine_key",
    subjectId: storedKeyId,
    subjectLabel: "dev-expenses-reader",
    metadata: {
      clientId: "dev-expenses-reader",
      kid: machineKid,
      thumbprint: "a".repeat(43),
      revokedAt: null,
    },
    ...overrides,
  });
}

/** A token row whose credential is the token, and whose metadata names the key that signed it. */
function tokenRow(overrides: Record<string, unknown> = {}) {
  return auditEvent({
    id: "audit-token",
    eventType: "machine_token.issued",
    actorType: "machine",
    actorId: "dev-expenses-reader",
    actorEmail: null,
    clientId: "dev-expenses-reader",
    subjectType: "machine_access_token",
    subjectId: "dev-usage-dev-expenses-reader-0",
    subjectLabel: "dev-expenses-reader",
    metadata: {
      clientId: "dev-expenses-reader",
      kid: machineKid,
      audience,
      requestedScopes: ["expenses:read"],
      grantedScopes: ["expenses:read"],
      jti: "dev-usage-dev-expenses-reader-0",
      issuedAt,
      expiresAt: "2026-12-11T07:05:00.000Z",
    },
    ...overrides,
  });
}

/** Renders the table with the rows and the total the list query would return. */
function renderTable(items: Array<Record<string, unknown>>, total = items.length) {
  mocks.useQuery.mockReturnValue({ data: { items, total }, error: null, isPending: false });
  return renderToStaticMarkup(<AuditEventsTable />);
}

function visibleText(html: string) {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

/** One data row's markup, in row order, with the header row left out. */
function rowHtml(html: string, index: number) {
  const rows = html.split("</tr>").slice(0, -1);
  return rows.slice(1)[index] ?? "";
}

/** The subject cell is the last column, so its cell is the last one of the row. */
function subjectCell(row: string) {
  return row.split("<td").at(-1) ?? "";
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("audit subject key line", () => {
  it("prints the key id on the key's own row", () => {
    const cell = subjectCell(rowHtml(renderTable([keyRow()]), 0));

    expect(visibleText(cell)).toContain(`Key ${machineKid}`);
    expect(cell).toContain(`<code>${machineKid}</code>`);
  });

  it("prints the key that signed a token under its own label, not as the credential", () => {
    const cell = subjectCell(rowHtml(renderTable([tokenRow()]), 0));

    // The token is the credential the row is about; the key only signed it, and says so.
    expect(visibleText(cell)).toContain(`Signing key ${machineKid}`);
    expect(cell).toContain(`<code>${machineKid}</code>`);
    expect(visibleText(cell)).toContain("Token dev-usage-dev-expenses-reader-0");
  });

  it("prints the signing key a token row records, even where the key row was written later", () => {
    // The seed writes token rows for clients that have no machine and no key, two days before the
    // seeded key was created. What the key row's absence means is the coverage list's claim; the
    // cell prints the key the row records and does not decide whether the key existed.
    const cell = subjectCell(
      rowHtml(
        renderTable([
          tokenRow({
            id: "audit-old-token",
            occurredAt: "2026-12-09T06:37:09.000Z",
            actorId: "dev-invoice-sync",
            clientId: "dev-invoice-sync",
            subjectId: "dev-usage-dev-invoice-sync-0",
            subjectLabel: "dev-invoice-sync",
            metadata: {
              clientId: "dev-invoice-sync",
              kid: machineKid,
              audience,
              jti: "dev-usage-dev-invoice-sync-0",
            },
          }),
        ]),
        0,
      ),
    );

    expect(visibleText(cell)).toContain(`Signing key ${machineKid}`);
    expect(visibleText(cell)).toContain("Token dev-usage-dev-invoice-sync-0");
  });

  it("prints no key line on an ID-JAG row that records the signing key", () => {
    const cell = subjectCell(
      rowHtml(
        renderTable([
          auditEvent({
            eventType: "id_jag.issued",
            subjectType: "id_jag",
            subjectId: "dev-usage-expenses-0",
            subjectLabel: "weldall-cli-at-expenses",
            metadata: {
              audience: "https://expenses.seibert.localdev",
              resource: audience,
              targetClientId: "weldall-cli-at-expenses",
              jti: "dev-usage-expenses-0",
              kid: "weldall-e2e",
            },
          }),
        ]),
        0,
      ),
    );

    expect(visibleText(cell)).not.toContain("Key");
    expect(cell).not.toContain("<code>weldall-e2e</code>");
    expect(visibleText(cell)).toContain("Token dev-usage-expenses-0");
  });

  it("names the resource an ID-JAG row reached and the scopes it carried", () => {
    const cell = subjectCell(
      rowHtml(
        renderTable([
          auditEvent({
            eventType: "id_jag.issued",
            subjectType: "id_jag",
            subjectId: "dev-usage-expenses-0",
            subjectLabel: "weldall-cli-at-expenses",
            metadata: {
              audience: "https://expenses.seibert.localdev",
              resource: audience,
              targetClientId: "weldall-cli-at-expenses",
              requestedScopes: ["expenses:read"],
              grantedScopes: ["expenses:read", "expenses:write"],
              jti: "dev-usage-expenses-0",
              kid: "weldall-e2e",
            },
          }),
        ]),
        0,
      ),
    );

    // The label names the client that received the grant; the resource it reached is not on it.
    expect(visibleText(cell)).toContain(`Resource ${audience}`);
    expect(visibleText(cell)).toContain("Scopes expenses:read, expenses:write");
    expect(visibleText(cell)).toContain("Token dev-usage-expenses-0");
  });
});

describe("audit subject labels", () => {
  it("labels the object, the token and the key, so the three are distinguishable", () => {
    const html = renderTable([tokenRow(), keyRow()]);
    const tokenCell = subjectCell(rowHtml(html, 0));
    const keyCell = subjectCell(rowHtml(html, 1));

    // The object is the link the cell leads with, and every value under it carries its own label.
    expect(visibleText(tokenCell)).toContain(
      "Object dev-expenses-reader Token dev-usage-dev-expenses-reader-0 Signing key dev-m2m-e2e",
    );
    expect(visibleText(keyCell)).toContain(`Object dev-expenses-reader Key ${machineKid}`);
    // No value is printed bare, so a token id cannot be read as the key beside it.
    for (const cell of [tokenCell, keyCell]) {
      const values = [...cell.matchAll(/<code>/g)].length;
      const labelled = [
        ...cell.matchAll(/(?:Token|Signing key|Key|Resource|Scopes|Object ID) <code>/g),
      ].length;
      expect(labelled).toBe(values);
    }
  });

  it("labels the resource the seed wrote in the subject id", () => {
    const cell = subjectCell(
      rowHtml(
        renderTable([tokenRow({ subjectId: audience, subjectLabel: "dev-report-builder" })]),
        0,
      ),
    );

    expect(visibleText(cell)).toContain(
      `Object dev-report-builder Token dev-usage-dev-expenses-reader-0 Resource ${audience}`,
    );
    // The key signed the token; it is not the resource the row is about.
    expect(visibleText(cell)).toContain(`Signing key ${machineKid}`);
  });

  it("labels the stored object's own id when the label only names its kind", () => {
    const cell = subjectCell(
      rowHtml(
        renderTable([
          auditEvent({
            eventType: "login.provider.saved",
            subjectType: "login-provider",
            subjectId: "dev-idp",
            subjectLabel: "Login provider",
            metadata: { providerId: "dev-idp" },
          }),
        ]),
        0,
      ),
    );

    expect(visibleText(cell)).toContain("Object Login provider Object ID dev-idp");
    expect(cell).toContain("<code>dev-idp</code>");
  });
});
