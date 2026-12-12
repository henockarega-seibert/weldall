import { LinkProvider } from "@astryxdesign/core/Link";
import type { CSSProperties, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  useQueryStates: vi.fn(),
}));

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

const row = {
  id: "audit-1",
  schemaVersion: 1,
  eventType: "skill.created",
  occurredAt: "2026-12-12T09:14:00.000Z",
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
};

/**
 * Stands in for the router's link the way `providers.tsx` installs it, and records every href the
 * table hands to the router. Next prefetches a router link as soon as it is on screen, so an export
 * href here would request the export route on every page view.
 */
const routedHrefs: Array<string | null> = [];

type RouterLinkProps = {
  href?: string;
  to?: string;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
};

function RecordingLink({ href, to, children, className, style }: RouterLinkProps) {
  routedHrefs.push(href ?? to ?? null);
  return (
    <a className={className} href={href} style={style}>
      {children}
    </a>
  );
}

function renderTable(items: Array<Record<string, unknown>>, total = items.length) {
  mocks.useQuery.mockReturnValue({ data: { items, total }, error: null, isPending: false });
  routedHrefs.length = 0;
  const html = renderToStaticMarkup(
    <LinkProvider component={RecordingLink}>
      <AuditEventsTable />
    </LinkProvider>,
  );
  return { html, routedHrefs: [...routedHrefs] };
}

beforeEach(() => {
  mocks.useQueryStates.mockReturnValue([noQueryState, vi.fn()]);
});

describe("audit CSV export link", () => {
  it("is a plain anchor, so no router link points at the export route", () => {
    const { html, routedHrefs: routed } = renderTable([row]);

    expect(routed.length).toBeGreaterThan(0);
    expect(routed.filter((href) => href?.startsWith("/admin/audit/export"))).toEqual([]);
    expect(html).toContain('href="/admin/audit/export?sort=occurredAt.desc"');
    expect(html).toContain("Save CSV");
  });

  it("still renders the export link's filters and label as an anchor", () => {
    mocks.useQueryStates.mockReturnValue([
      { ...noQueryState, outcome: "denied", eventType: "skill.created" },
      vi.fn(),
    ]);

    const { html, routedHrefs: routed } = renderTable([row]);

    expect(routed.filter((href) => href?.startsWith("/admin/audit/export"))).toEqual([]);
    const anchor = html.match(/<a[^>]*href="\/admin\/audit\/export[^"]*"[^>]*>/)?.[0];
    expect(anchor).toBeDefined();
    expect(anchor).toContain("eventType=skill.created");
    expect(anchor).toContain("outcome=denied");
  });

  it("keeps the row's own links on the router", () => {
    // Guards the assertion above: the recording provider is wired in, so an empty export match
    // means the export link bypassed the router rather than the provider being absent.
    const { routedHrefs: routed } = renderTable([row]);

    expect(routed.some((href) => href?.startsWith("/admin/audit?"))).toBe(true);
    expect(routed.some((href) => href?.startsWith("/admin/skills/"))).toBe(true);
  });
});
