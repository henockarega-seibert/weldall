import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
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
  countVerifiedAdminEmails: () => 1,
}));
// The real PublicPage resolves the session and the header, none of which a denial body renders.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));

import { STATISTICS_SCOPE_KEY } from "@weldall/db";
import { ADMIN_SCOPE_KEY } from "@/server/admin/service";
import type { VisibleSkill } from "@/server/skills/service";
import { AccessDeniedNotice } from "../src/app/access-denied/page";
import {
  COPY_ANNOUNCEMENT,
  REQUEST_INSTRUCTION,
  RequestAccess,
  copyRequestAccessText,
  requestAccessSentence,
} from "../src/app/_components/request-access";
import { SkillCard } from "../src/app/_components/skill-directory";

const viewer = "sam@example.com";
const administrator = "admin@example.com";

const requestMarkup = (scopes: readonly string[] = [ADMIN_SCOPE_KEY]) =>
  renderToStaticMarkup(<RequestAccess email={viewer} route="/admin" scopes={scopes} />);

const cardScopes = ["expenses:read", "expenses:approve"];

function createLockedSkill(overrides: Partial<VisibleSkill> = {}): VisibleSkill {
  return {
    slug: "expense-review",
    title: "Review expenses",
    preview: "",
    requiredScopes: cardScopes,
    visibility: "DEFAULT",
    available: false,
    missingScopes: cardScopes,
    updatedAt: "2026-01-01T00:00:00.000Z",
    source: { type: "admin" },
    ...overrides,
  };
}

const cardMarkup = ({ isRequestOpen = false, skill = createLockedSkill() } = {}) =>
  renderToStaticMarkup(
    <SkillCard
      animationOrder={0}
      email={viewer}
      isRequestOpen={isRequestOpen}
      onToggleRequest={() => undefined}
      retrievalCount={0}
      skill={skill}
    />,
  );

/** The card's own request sentence: its missing scopes, the reader's address, its skill route. */
const cardSentence = (skill: VisibleSkill = createLockedSkill()) =>
  requestAccessSentence({
    email: viewer,
    route: `/skill/${skill.slug}`,
    scopes: skill.missingScopes,
  });

const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(writeText) } });
  return vi.mocked(navigator.clipboard.writeText);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request access", () => {
  it("pre-fills one sentence with the missing scopes and the signed-in address", () => {
    expect(
      requestAccessSentence({ email: viewer, route: "/admin", scopes: [ADMIN_SCOPE_KEY] }),
    ).toBe(`Please grant the ${ADMIN_SCOPE_KEY} scope to ${viewer} so I can open /admin.`);
    expect(
      requestAccessSentence({
        email: viewer,
        route: "/skills/expense-review",
        scopes: ["expenses:read", "expenses:approve"],
      }),
    ).toBe(
      `Please grant the expenses:read, expenses:approve scopes to ${viewer} ` +
        "so I can open /skills/expense-review.",
    );
  });

  it("renders the sentence as prose, with a copy button and the instruction kept out of it", () => {
    const html = requestMarkup();

    expect(html).toContain(`Please grant the ${ADMIN_SCOPE_KEY} scope to ${viewer}`);
    expect(html).toContain(REQUEST_INSTRUCTION);
    expect(html).toContain("<p");
    // Prose, not the monospace style used for literal keys.
    expect(html).not.toContain("<code");
    expect(html).toContain("Copy request");
    expect(html).toContain('type="button"');
  });

  it("announces the copy result in a polite live region", () => {
    const html = requestMarkup();

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(COPY_ANNOUNCEMENT.idle).toBe("");
    expect(COPY_ANNOUNCEMENT.copied).toBe("Request copied");
    expect(COPY_ANNOUNCEMENT.failed).not.toBe("");
    expect(COPY_ANNOUNCEMENT.failed).not.toBe(COPY_ANNOUNCEMENT.copied);
  });

  it("copies the sentence alone, never the instruction meant for the reader", async () => {
    const writeText = stubClipboard(async () => undefined);
    const sentence = requestAccessSentence({
      email: viewer,
      route: "/admin",
      scopes: [ADMIN_SCOPE_KEY],
    });

    await expect(copyRequestAccessText(sentence)).resolves.toBe("copied");

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(sentence);
    expect(writeText.mock.calls[0]?.[0]).not.toContain(REQUEST_INSTRUCTION);
  });

  it("reports a failed copy instead of throwing", async () => {
    stubClipboard(async () => {
      throw new Error("clipboard unavailable");
    });

    await expect(copyRequestAccessText("Please grant a scope.")).resolves.toBe("failed");
    expect(COPY_ANNOUNCEMENT.failed).toBe("Could not copy the request");
  });

  it("never puts a third party's name or address in the copyable text", async () => {
    const writeText = stubClipboard(async () => undefined);
    const html = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall={false} scopeKey={ADMIN_SCOPE_KEY} />,
    );

    await copyRequestAccessText(
      requestAccessSentence({ email: viewer, route: "/admin", scopes: [ADMIN_SCOPE_KEY] }),
    );
    const copied = writeText.mock.calls[0]?.[0] ?? "";

    expect(copied).toContain(viewer);
    expect(copied).not.toContain(administrator);
    expect(copied).not.toContain("Weldall administrator");
    // One address, the reader's own.
    expect(copied.split("@")).toHaveLength(2);
    expect(html).not.toContain(administrator);
  });

  it("puts the same request line on both denial surfaces", () => {
    const admin = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall={false} scopeKey={ADMIN_SCOPE_KEY} />,
    );
    const statistics = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall={false} scopeKey={STATISTICS_SCOPE_KEY} />,
    );

    expect(admin).toContain(
      requestAccessSentence({ email: viewer, route: "/admin", scopes: [ADMIN_SCOPE_KEY] }),
    );
    expect(statistics).toContain(
      requestAccessSentence({
        email: viewer,
        route: "/statistics",
        scopes: [STATISTICS_SCOPE_KEY],
      }),
    );
    for (const html of [admin, statistics]) {
      expect(occurrences(html, "Please grant the")).toBe(1);
      expect(occurrences(html, "Copy request")).toBe(1);
      expect(html).toContain(REQUEST_INSTRUCTION);
    }
    expect(admin).not.toContain(STATISTICS_SCOPE_KEY);
    expect(statistics).not.toContain(ADMIN_SCOPE_KEY);
  });

  it("keeps the request line in one module, so no surface grows its own copy", () => {
    const appDir = fileURLToPath(new URL("../src/app", import.meta.url));
    const offenders = readdirSync(appDir, { recursive: true })
      .map((entry) => String(entry))
      .filter((entry) => entry.endsWith(".tsx") || entry.endsWith(".ts"))
      .filter((entry) => readFileSync(join(appDir, entry), "utf8").includes("Please grant the"));

    expect(offenders).toEqual([join("_components", "request-access.tsx")]);
  });

  it("gives a locked card one quiet action and leaves the request block closed", () => {
    const html = cardMarkup();

    expect(occurrences(html, ">Request access<")).toBe(1);
    expect(html).toContain('aria-label="Request access to Review expenses"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('type="button"');
    // Closed: no sentence and no copy button on the card until the action is used.
    expect(html).not.toContain("Please grant the");
    expect(html).not.toContain("Copy request");
  });

  it("opens the existing request block, pre-filled with that card's missing scopes", () => {
    const html = cardMarkup({ isRequestOpen: true });

    expect(html).toContain(
      `Please grant the expenses:read, expenses:approve scopes to ${viewer} ` +
        "so I can open /skill/expense-review.",
    );
    expect(html).toContain(cardSentence());
    expect(html).toContain('aria-expanded="true"');
    expect(occurrences(html, "Please grant the")).toBe(1);
    expect(occurrences(html, "Copy request")).toBe(1);
  });

  it("keeps the block off the whole list until a reader opens one card", () => {
    const html = ["a", "b", "c"]
      .map((slug) => cardMarkup({ skill: createLockedSkill({ slug, title: `Skill ${slug}` }) }))
      .join("");

    expect(occurrences(html, ">Request access<")).toBe(3);
    expect(occurrences(html, "Please grant the")).toBe(0);
    expect(occurrences(html, "Copy request")).toBe(0);
  });

  it("leaves an available card without a request action", () => {
    const html = cardMarkup({ skill: createLockedSkill({ available: true, missingScopes: [] }) });

    expect(html).not.toContain("Request access");
    expect(html).not.toContain("Please grant the");
  });

  it("keeps a third party's name and address out of a card's copyable sentence", async () => {
    const writeText = stubClipboard(async () => undefined);

    await copyRequestAccessText(cardSentence());
    const copied = writeText.mock.calls[0]?.[0] ?? "";

    expect(copied).toContain(viewer);
    expect(copied).not.toContain(administrator);
    expect(copied).not.toContain("Weldall administrator");
    // One address, the reader's own.
    expect(copied.split("@")).toHaveLength(2);
    // The instruction is for the reader and stays outside the sentence.
    expect(copied).not.toContain(REQUEST_INSTRUCTION);
    expect(cardMarkup({ isRequestOpen: true })).toContain(REQUEST_INSTRUCTION);
  });
});
