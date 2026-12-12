import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_SCOPE_DEFINITIONS } from "@weldall/db";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  tableQuery: { q: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.query }));
// The table reads two requests; the options' `kind` tells the mocked answers apart.
vi.mock("@/trpc/react", () => {
  const queryOptions = (kind: string) => ({ kind });
  return {
    useTRPC: () => ({
      admin: {
        users: { list: { queryOptions: () => queryOptions("users") } },
        assignments: { list: { queryOptions: () => queryOptions("assignments") } },
      },
    }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("nuqs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("nuqs")>()),
  useQueryStates: () => [mocks.tableQuery, vi.fn()],
}));
// The directory names the reader's own address in the request, so the card needs a session.
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { email: "sam@example.com" } } }) },
}));

import type { VisibleSkill } from "@/server/skills/service";
import { SkillCard, SkillDirectory } from "../src/app/_components/skill-directory";
import { UsersTable } from "../src/app/admin/users/users-table";

type Row = {
  createdAt: string;
  email: string;
  emailVerified: boolean;
  id: string;
  name: string;
};
type Assignment = { id: string; email: string; scopes: string[] };

const alice: Row = {
  createdAt: "2026-01-01T00:00:00.000Z",
  email: "alice@example.test",
  emailVerified: true,
  id: "user-alice",
  name: "Alice",
};

/** One page of people and one page of assignments, as the two requests behind the table answer. */
function respond({
  users = [],
  assignments = [],
}: { users?: Row[]; assignments?: Assignment[] } = {}) {
  mocks.query.mockImplementation((options: { kind?: string }) =>
    options?.kind === "assignments"
      ? { data: { items: assignments, total: assignments.length }, error: null, isPending: false }
      : { data: { items: users, total: users.length }, error: null, isPending: false },
  );
}

function renderUsers() {
  return renderToStaticMarkup(<UsersTable />);
}

/** The one link to an assignment's page, with its content, so the test reads the link itself. */
function assignmentLink(html: string, id: string): string {
  const match = new RegExp(`<a[^>]*href="/admin/assignments/${id}"[^>]*>([\\s\\S]*?)</a>`).exec(
    html,
  );
  return match?.[1] ?? "";
}

const lockedSkill: VisibleSkill = {
  slug: "expense-review",
  title: "Review expenses",
  preview: "",
  requiredScopes: ["expenses:read"],
  visibility: "DEFAULT",
  available: false,
  missingScopes: ["expenses:read"],
  updatedAt: "2026-01-01T00:00:00.000Z",
  source: { type: "admin" },
};

function lockedCard(canGrant = false): string {
  return renderToStaticMarkup(
    <SkillCard
      animationOrder={0}
      canGrant={canGrant}
      email="sam@example.com"
      isRequestOpen={false}
      isRequested={false}
      onToggleRequest={() => undefined}
      retrievalCount={0}
      skill={lockedSkill}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tableQuery = { q: "", page: 1, sort: [] };
  respond();
});

describe("S17: the column names what it holds, not the person's whole access", () => {
  it("names the source of the scopes beside the column name", () => {
    const html = renderUsers();

    expect(html).toContain('aria-label="Direct scopes (own email assignment)"');
    expect(html).toContain(">Direct scopes (own email assignment)<");
  });

  it("says what direct means and what else grants access", () => {
    const text = readableText(renderUsers());

    expect(text).toContain(
      "Direct scopes are what this person's own email scope assignment grants. Group assignments grant scopes as well.",
    );
  });

  it("does not point at an Effective access section", () => {
    const text = readableText(renderUsers());

    expect(text).not.toContain("Effective access");
  });

  it("names the section and the tab a support answer points at", () => {
    const text = readableText(renderUsers());

    expect(text).toContain(
      "The person's page lists the two together in its Access section, on the Scopes tab.",
    );
  });
});

describe("S27: the row reaches the grant and the audit history behind it", () => {
  it("opens the person's own assignment from the scopes cell", () => {
    respond({
      users: [alice],
      assignments: [{ id: "assignment-alice", email: alice.email, scopes: ["expenses:read"] }],
    });

    const html = renderUsers();
    const link = assignmentLink(html, "assignment-alice");

    // The name is the link's own text, so a screen reader and a voice command both reach it.
    expect(readableText(link)).toContain("Open the scope assignment for alice@example.test");
    expect(readableText(link)).toContain("expenses:read");
  });

  it("carries the audit-history link the assignment page builds, filtered to the person", () => {
    respond({
      users: [alice],
      assignments: [{ id: "assignment-alice", email: alice.email, scopes: ["expenses:read"] }],
    });

    const html = renderUsers();

    expect(html).toContain('aria-label="Audit history for alice@example.test"');
    expect(html).toContain('href="/admin/audit?actorEmail=alice%40example.test"');
  });

  it("offers no assignment link to a person who holds no scopes", () => {
    respond({ users: [alice] });

    const html = renderUsers();

    expect(html).toContain("No direct scopes");
    expect(html).not.toContain("Open the scope assignment for");
  });
});

describe("S42: a weldall: key carries the meaning /admin/scopes prints", () => {
  it.each(
    SYSTEM_SCOPE_DEFINITIONS.map(
      (definition) => [definition.key, definition.description] as [string, string],
    ),
  )("prints the meaning of %s as readable text beside the key", (key, description) => {
    respond({
      users: [alice],
      assignments: [{ id: "assignment-alice", email: alice.email, scopes: [key] }],
    });

    // Every title attribute removed: a meaning that lived in a tooltip disappears with them.
    const text = readableText(renderUsers().replace(/\btitle="[^"]*"/g, ""));

    expect(text).toContain(key);
    expect(text).toContain(description);
  });

  it("prints no meaning beside a key the registry does not define", () => {
    respond({
      users: [alice],
      assignments: [{ id: "assignment-alice", email: alice.email, scopes: ["expenses:read"] }],
    });

    const text = readableText(renderUsers());

    expect(text).toContain("expenses:read");
    expect(text).not.toContain("View org-wide Weldall usage statistics.");
  });
});

describe("locked skill card request branch", () => {
  it("links the grant for a reader holding welddall:administer", () => {
    const html = lockedCard(true);

    expect(html).toContain('href="/admin/assignments/new?scope=expenses:read"');
    expect(html).toContain(">Grant expenses:read in scope assignments<");
    expect(html).not.toContain("Request access");
    // The reader can grant, so nothing tells them an administrator has to.
    expect(html).not.toContain("An administrator must grant");
    expect(html).toContain("Missing scope: expenses:read.");
  });

  it("offers the request to a reader who cannot grant, and no grant link", () => {
    const html = lockedCard();

    expect(html).toContain('aria-label="Copy the access request for Review expenses"');
    expect(html).not.toContain("Grant it");
    expect(html).not.toContain('href="/admin/assignments"');
    expect(html).toContain("An administrator must grant it.");
  });

  it("says what the request does and denies a queue, once for the list", () => {
    const requestable = readableText(
      renderToStaticMarkup(<SkillDirectory retrievalCounts={{}} skills={[lockedSkill]} />),
    );

    expect(requestable).toContain(
      "A locked card offers a sentence you copy and send to an administrator yourself. Weldall keeps no request queue.",
    );

    // A reader who grants needs no explanation of a request they never see.
    const grantable = renderToStaticMarkup(
      <SkillDirectory canGrant retrievalCounts={{}} skills={[lockedSkill]} />,
    );
    expect(grantable).not.toContain("Weldall keeps no request queue");
  });
});

/** Text as a reader sees it: tags removed, whitespace collapsed. */
function readableText(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
