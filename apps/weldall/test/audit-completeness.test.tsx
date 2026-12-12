import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { developmentSeedMachineClientIds } from "../src/app/admin/machines/machine-audit";
import { AUDIT_EVENT_COPY, AUDIT_UNRECORDED_GROUPS } from "../src/lib/audit-event-labels";
import { AUDIT_EVENT_TYPES } from "../src/lib/audit";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

// Both pages read one list query each, so the query key is what tells their results apart.
vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.useQuery }));
vi.mock("../src/trpc/react", () => {
  const queryOptions = (key: string) => ({ key });
  return {
    useTRPC: () => ({
      admin: {
        auditEvents: { list: { queryOptions: () => queryOptions("audit") } },
        machineClients: { list: { queryOptions: () => queryOptions("machines") } },
      },
    }),
  };
});
vi.mock("nuqs", () => ({
  createParser: () => ({ withDefault: () => ({}) }),
  parseAsInteger: { withDefault: () => ({}) },
  parseAsString: { withDefault: () => ({}) },
  useQueryStates: mocks.useQueryStates,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// The real one portals into a chrome the table does not own, so a static render would drop it.
vi.mock("../src/app/_components/herocrumbs", () => ({
  HerocrumbsActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import AuditPage from "../src/app/admin/audit/page";
import { MachinesTable } from "../src/app/admin/machines/machines-table";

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

/** The only machine client seed.dev.ts registers; the other seed ids exist only as token rows. */
const registeredMachine = {
  id: "machine-client-dev-expenses-reader",
  clientId: "dev-expenses-reader",
  name: "Development expenses reader",
  enabled: true,
  deactivatedAt: null,
  version: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  management: { type: "manual" },
  keys: [],
  access: { resourceIds: [], resources: [], scopeIds: [], scopes: [] },
};

function visibleText(html: string) {
  return [...html.matchAll(/>([^<>]+)</g)]
    .map((match) => match[1])
    .join(" ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The rendered items under the page's "Not recorded here:" heading. */
function unrecordedItems(html: string): string[] {
  const section = html.split("Not recorded here:").at(-1) ?? "";
  return [...section.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) =>
    visibleText(match[1]).replace(/\s+/g, " ").trim(),
  );
}

function gap(items: string[], label: string): string {
  const item = items.find((entry) => entry.startsWith(`${label}:`));
  expect(item, label).toBeDefined();
  return item ?? "";
}

function renderAuditPage() {
  return renderToStaticMarkup(<AuditPage />);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
  mocks.useQuery.mockImplementation((options: { key?: string }) =>
    options.key === "machines"
      ? { data: [registeredMachine], isPending: false, error: null }
      : { data: { items: [], total: 0 }, isPending: false, error: null },
  );
});

describe("audit coverage list", () => {
  it("names skill retrieval as a gap the audit log does not hold", () => {
    const items = unrecordedItems(renderAuditPage());
    const skillGap = gap(items, "Skill retrievals");

    // The vocabulary agrees with the claim: no retrieval event type exists to record it.
    expect(AUDIT_EVENT_TYPES.filter((eventType) => /retriev/i.test(eventType))).toEqual([]);
    expect(skillGap).toMatch(/writes no audit event/);
    // The page says where the usage figure a reader sees does come from.
    expect(skillGap).toMatch(/retrieval record/);
  });

  it("lists the machine lifecycle steps the seeded usage clients never write", () => {
    const machineGap = gap(unrecordedItems(renderAuditPage()), "Machine lifecycle");

    for (const step of ["creation", "key-registration", "access-grant"]) {
      expect(machineGap, step).toContain(step);
    }
  });

  it("gives connection credential rejection its own label, not a connector label", () => {
    const credentialGap = gap(
      unrecordedItems(renderAuditPage()),
      "Connection credential rejection",
    );

    // No recorded event type carries it, so the three connector labels stay generic.
    expect(AUDIT_EVENT_TYPES.filter((eventType) => /credential|reject/i.test(eventType))).toEqual(
      [],
    );
    const connectorLabels = Object.entries(AUDIT_EVENT_COPY)
      .filter(([eventType]) => eventType.startsWith("connector."))
      .map(([, copy]) => copy.label);
    expect(connectorLabels).toHaveLength(3);
    for (const label of connectorLabels) expect(label).not.toMatch(/credential|reject/i);

    expect(credentialGap).toMatch(/no event of its own/);
    expect(credentialGap).toMatch(/connector request or connection refresh/);
  });

  it("ends every gap with the surface that answers it", () => {
    const items = unrecordedItems(renderAuditPage());

    expect(items).toHaveLength(AUDIT_UNRECORDED_GROUPS.length);
    for (const entry of AUDIT_UNRECORDED_GROUPS) {
      const rendered = items.find((item) => item.startsWith(entry));
      expect(rendered, entry).toBeDefined();
      const nextStep = (rendered ?? "").slice(entry.length).trim();
      expect(nextStep.endsWith("."), entry).toBe(true);
      expect(nextStep.split(". "), entry).toHaveLength(1);
      expect(nextStep, entry).toMatch(/login provider|connections page|machine page/i);
    }
  });
});

describe("seeded machine clients", () => {
  /** The seed ids the inventory does not hold: every one except the client seed.dev.ts registers. */
  const seededWithoutRow = developmentSeedMachineClientIds.filter(
    (clientId) => clientId !== registeredMachine.clientId,
  );

  it("states the machine limit without a seed record, and leaves the seeded clients to the machines page", () => {
    const auditText = visibleText(renderAuditPage()).replace(/\s+/g, " ");
    const machinesText = visibleText(
      renderToStaticMarkup(<MachinesTable auditClientIds={developmentSeedMachineClientIds} />),
    ).replace(/\s+/g, " ");

    expect(seededWithoutRow).toEqual(["dev-invoice-sync", "dev-report-builder"]);
    // The machines page answers "which clients": it names every seed id the inventory does not hold.
    for (const clientId of seededWithoutRow) {
      expect(machinesText, clientId).toContain(clientId);
    }
    // The audit page states the limit for any client and names no record, so no seed id leaks in.
    for (const clientId of seededWithoutRow) {
      expect(auditText, clientId).not.toContain(clientId);
    }
    expect(gap(unrecordedItems(renderAuditPage()), "Machine lifecycle")).toMatch(
      /token rows can name a client with no machine client row/,
    );
    // The same claim on both pages: a token row without a machine client row.
    expect(auditText).toMatch(/machine client row/);
    expect(machinesText).toMatch(/without a machine client row/);
    // The client the seed does register is not named as a gap on either page.
    expect(unrecordedItems(renderAuditPage()).join(" ")).not.toContain(registeredMachine.clientId);
  });
});
