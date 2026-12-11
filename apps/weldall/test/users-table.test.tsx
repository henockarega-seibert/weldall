import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  tableQuery: { q: "", page: 1, sort: [] as { id: string; desc: boolean }[] },
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.query }));
vi.mock("@/trpc/react", () => {
  const queryOptions = () => ({});
  return {
    useTRPC: () => ({
      admin: {
        users: { list: { queryOptions } },
        assignments: { list: { queryOptions } },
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

const emptyPage = { data: { items: [], total: 0 }, isPending: false, error: null };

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
  mocks.query.mockReturnValue(emptyPage);
});

describe("users table scopes column", () => {
  it("names the column for direct scopes rather than scopes in general", () => {
    const html = renderToStaticMarkup(<UsersTable />);

    expect(html).toContain('aria-label="Direct scopes"');
    expect(html).toContain(">Direct scopes<");
  });

  it("says what direct means and what else grants access", () => {
    const text = readableText(renderToStaticMarkup(<UsersTable />));

    expect(text).toContain(
      "Direct scopes are what this person's own email scope assignment grants. Group assignments grant scopes as well.",
    );
  });

  it("does not point at an Effective access section", () => {
    const text = readableText(renderToStaticMarkup(<UsersTable />));

    expect(text).not.toContain("Effective access");
  });

  it("names the section and the tab a support answer points at", () => {
    const text = readableText(renderToStaticMarkup(<UsersTable />));

    expect(text).toContain(
      "The person's page lists the two together in its Access section, on the Scopes tab.",
    );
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
