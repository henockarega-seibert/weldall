import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
  isAdminEmail: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: () => undefined }));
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
  isAdminEmail: mocks.isAdminEmail,
  requireAdminUser: mocks.requireAdminUser,
  countVerifiedAdminEmails: () => 1,
}));
vi.mock("@/server/agents/service", () => ({
  agentContent: () => null,
  agentsOffered: async () => false,
  listVisibleAgents: async () => ({ items: [] }),
  sharedByLabel: () => "",
}));
vi.mock("@/server/apps/service", () => ({
  appsOffered: async () => false,
  listVisibleApps: async () => ({ items: [] }),
  ownerLabel: () => "",
  reviewDueSoon: () => false,
}));
vi.mock("@/server/branding", () => ({
  getEffectiveCliLogoUrls: async () => ({ light: "", dark: "" }),
}));
vi.mock("@/server/skills/catalogs", () => ({ refreshDueCatalogs: () => undefined }));
vi.mock("@/server/statistics/access", () => ({ canViewStatistics: async () => false }));
// The real PublicPage resolves the session and the header, none of which a denial body renders.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));
// The directory shells around the empty state are not what these assertions are about.
vi.mock("../src/app/_components/directory-header", () => ({
  DirectoryHeader: ({ children }: { children?: React.ReactNode }) => <header>{children}</header>,
}));
vi.mock("../src/app/_components/directory-user-menu", () => ({ DirectoryUserMenu: () => null }));
// The skills directory names the reader's own address in the request, so it needs a session.
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { email: "sam@example.com" } } }) },
}));

import { STATISTICS_SCOPE_KEY } from "@weldall/db";
import { ADMIN_SCOPE_KEY } from "@/server/admin/service";
import type { VisibleSkill } from "@/server/skills/service";
import { AccessDeniedNotice } from "../src/app/access-denied/page";
import AgentsPage from "../src/app/agents/page";
import AppsPage from "../src/app/apps/page";
import {
  ASSIGNMENTS_ROUTE,
  COPY_ANNOUNCEMENT,
  REQUEST_INSTRUCTION,
  REQUESTED_LABEL,
  REQUESTED_NOTE,
  RequestAccess,
  copyRequestAccessText,
  grantScopeHref,
  readRequestedRoutes,
  rememberRequestedRoute,
  requestAccessSentence,
  requestEnableSentence,
  sendRequestAccess,
} from "../src/app/_components/request-access";
import { SkillCard, SkillDirectory, skillRoute } from "../src/app/_components/skill-directory";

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

const cardMarkup = ({
  canGrant = false,
  isRequestOpen = false,
  isRequested = false,
  skill = createLockedSkill(),
} = {}) =>
  renderToStaticMarkup(
    <SkillCard
      animationOrder={0}
      canGrant={canGrant}
      email={viewer}
      isRequestOpen={isRequestOpen}
      isRequested={isRequested}
      onToggleRequest={() => undefined}
      retrievalCount={0}
      skill={skill}
    />,
  );

/** The card's own request sentence: its missing scopes, the reader's address, its skill route. */
const cardSentence = (skill: VisibleSkill = createLockedSkill()) =>
  requestAccessSentence({
    email: viewer,
    route: skillRoute(skill.slug),
    scopes: skill.missingScopes,
  });

const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(writeText) } });
  return vi.mocked(navigator.clipboard.writeText);
}

/** A browser with an empty `localStorage`, so the requested state can be exercised without jsdom. */
function stubStorage() {
  const entries = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    },
  });
  return entries;
}

beforeEach(() => {
  mocks.isAdminEmail.mockResolvedValue(false);
  mocks.getSession.mockResolvedValue({
    user: { id: "user-1", email: viewer },
    session: { id: "session-1" },
  });
});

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

  it(
    "keeps the request line in one module, so no surface grows its own copy",
    () => {
      const offenders = appSourceFiles()
        .filter(({ text }) => text.includes("Please grant the"))
        .map(({ path }) => path);

      expect(offenders).toEqual([join("_components", "request-access.tsx")]);
    },
    SCAN_TIMEOUT,
  );

  it(
    "keeps the copy action in that module too, so one component owns the request",
    () => {
      const offenders = appSourceFiles()
        .filter(({ text }) => text.includes("Copy request"))
        .map(({ path }) => path);

      expect(offenders).toEqual([join("_components", "request-access.tsx")]);
    },
    SCAN_TIMEOUT,
  );

  it(
    "reuses that component on every surface that names an administrator",
    () => {
      // /scopes and /connectors are written by other slices; these are the four this slice owns.
      for (const surface of [
        "_components/skill-directory.tsx",
        "agents/page.tsx",
        "apps/page.tsx",
        "access-denied/page.tsx",
      ]) {
        const text = appSourceFiles().find(({ path }) => path === surface)?.text;

        expect(text, surface).toBeDefined();
        expect(text, surface).toContain("RequestAccess");
        expect(text, surface).toMatch(/from "\.{1,2}\/(_components\/)?request-access"/u);
      }
    },
    SCAN_TIMEOUT,
  );

  it("asks for a switch to be turned on where no scope is missing", () => {
    expect(
      requestEnableSentence("turn on “Discover apps from this resource” so I can open /apps"),
    ).toBe("Please turn on “Discover apps from this resource” so I can open /apps.");
    const html = renderToStaticMarkup(
      <RequestAccess
        ask="turn on “Discover apps from this resource” so I can open /apps"
        email={viewer}
        route="/apps"
      />,
    );

    expect(html).toContain("Please turn on “Discover apps from this resource”");
    expect(html).toContain("Copy request");
    // No scope is named because none is missing.
    expect(html).not.toContain("scope");
  });
});

describe("requested state", () => {
  it("remembers a sent request once per route, in the browser that sent it", () => {
    const entries = stubStorage();

    rememberRequestedRoute("/apps");
    rememberRequestedRoute("/apps");
    rememberRequestedRoute("/agents");

    expect(readRequestedRoutes()).toEqual(["/apps", "/agents"]);
    expect(entries.get("weldall:requested-access")).toBe('["/apps","/agents"]');
  });

  it("reads nothing from a browser with no stored requests or unreadable state", () => {
    stubStorage();
    expect(readRequestedRoutes()).toEqual([]);

    const entries = stubStorage();
    entries.set("weldall:requested-access", "not json");
    expect(readRequestedRoutes()).toEqual([]);
  });

  it("marks a route only when the copy actually reached the clipboard", async () => {
    stubStorage();
    stubClipboard(async () => undefined);
    await expect(
      sendRequestAccess({ route: "/apps", sentence: "Please turn it on." }),
    ).resolves.toBe("copied");
    expect(readRequestedRoutes()).toContain("/apps");

    stubStorage();
    stubClipboard(async () => {
      throw new Error("clipboard unavailable");
    });
    await expect(
      sendRequestAccess({ route: "/agents", sentence: "Please turn it on." }),
    ).resolves.toBe("failed");
    expect(readRequestedRoutes()).not.toContain("/agents");
  });

  it("shows a card that has been asked for as requested, not as the same button again", () => {
    const html = cardMarkup({ isRequested: true });

    expect(html).toContain(REQUESTED_LABEL);
    expect(html).toContain(REQUESTED_NOTE);
    expect(html).not.toContain("Request access");
    expect(html).not.toContain("Please grant the");
    expect(html).not.toContain("Copy request");
  });

  it("keeps a requested card's state visible in text, not by colour alone", () => {
    const html = cardMarkup({ isRequested: true });

    expect(html).toContain('data-state="requested"');
    expect(html).toContain('role="status"');
    expect(REQUESTED_LABEL).not.toBe("");
    expect(REQUESTED_NOTE).not.toBe("");
  });
});

describe("scope keys the reader does not hold", () => {
  it("lists only the missing scopes, never a scope the reader already holds", () => {
    const held = "expenses:read";
    const missing = "expenses:approve";
    const html = cardMarkup({
      isRequestOpen: true,
      skill: createLockedSkill({ requiredScopes: [held, missing], missingScopes: [missing] }),
    });

    expect(html).toContain(`Please grant the ${missing} scope to ${viewer}`);
    expect(html).not.toContain(held);
    expect(html).not.toContain("expenses:read");
  });

  it(
    "never hands the component a skill's full scope requirement",
    () => {
      const offenders = appSourceFiles()
        .filter(({ text }) => /scopes=\{[^}]*requiredScopes/u.test(text))
        .map(({ path }) => path);

      expect(offenders).toEqual([]);
    },
    SCAN_TIMEOUT,
  );
});

describe("empty states", () => {
  it("links the admin list that fixes the state, for a reader who can open it", async () => {
    mocks.isAdminEmail.mockResolvedValue(true);

    for (const html of [
      renderToStaticMarkup(await AgentsPage()),
      renderToStaticMarkup(await AppsPage()),
    ]) {
      expect(html).toContain('href="/admin/resources"');
      // The reader can open the switch, so nothing is sent to anybody.
      expect(html).not.toContain("Copy request");
      expect(html).not.toContain("<h2");
    }
  });

  it("gives a reader who cannot open the admin page the request instead of a refusal", async () => {
    mocks.isAdminEmail.mockResolvedValue(false);

    for (const html of [
      renderToStaticMarkup(await AgentsPage()),
      renderToStaticMarkup(await AppsPage()),
    ]) {
      expect(html).not.toContain('href="/admin');
      expect(html).toContain("Copy request");
      expect(html).toContain(REQUEST_INSTRUCTION);
      // No scope is missing on these two surfaces, so the request names no scope key.
      expect(readableText(html)).not.toContain("scope");
    }
  });

  it("offers the request on the empty skills directory, which names an administrator too", () => {
    const html = renderToStaticMarkup(
      createElement(
        NuqsTestingAdapter,
        null,
        createElement(SkillDirectory, { retrievalCounts: {}, skills: [] }),
      ),
    );

    expect(readableText(html)).toContain(
      "Your Weldall administrator can give you access to organization skills.",
    );
    expect(occurrences(html, "Copy request")).toBe(1);
    expect(html).toContain(REQUEST_INSTRUCTION);
    expect(html).toContain(
      "Please give this account access to the organization skills in this directory " +
        "so I can open /skills.",
    );
    // No grant link: this reader cannot open the page that grants.
    expect(html).not.toContain(ASSIGNMENTS_ROUTE);
  });

  it("keeps the measured copy under the level-1 heading on both pages", async () => {
    const agents = renderToStaticMarkup(await AgentsPage());
    const apps = renderToStaticMarkup(await AppsPage());

    expect(readableText(agents)).toContain(
      "Agents stay off until an administrator turns on “Discover agents from this resource” on a resource’s page in Resources.",
    );
    expect(readableText(apps)).toContain(
      "Apps stay off until an administrator turns on “Discover apps from this resource” on a resource’s page in Resources.",
    );
    for (const html of [agents, apps]) {
      expect(occurrences(html, "<h1")).toBe(1);
      expect(html).not.toContain("<h2");
    }
  });
});

describe("the grant branch", () => {
  it("links the assignment list filtered to the scope it names", () => {
    expect(grantScopeHref([STATISTICS_SCOPE_KEY])).toBe(
      `${ASSIGNMENTS_ROUTE}?scope=${STATISTICS_SCOPE_KEY}`,
    );
    // No key to name means the whole list, not a filter with an empty value.
    expect(grantScopeHref([])).toBe(ASSIGNMENTS_ROUTE);
    // One link carries one filter, so a card with two missing keys opens the first.
    expect(grantScopeHref(cardScopes)).toBe(`${ASSIGNMENTS_ROUTE}?scope=expenses:read`);
  });

  it("gives an administrator the self-grant sentence on the empty directory", () => {
    const html = renderToStaticMarkup(
      createElement(
        NuqsTestingAdapter,
        null,
        createElement(SkillDirectory, { canGrant: true, retrievalCounts: {}, skills: [] }),
      ),
    );

    expect(readableText(html)).toContain(
      "You hold the administrator scope, so you can grant access to the organization skills yourself.",
    );
    expect(html).toContain(`href="${ASSIGNMENTS_ROUTE}"`);
    // The grant happens on the assignment page, so nothing is copied and nobody is asked.
    expect(html).not.toContain("Copy request");
    expect(html).not.toContain(REQUEST_INSTRUCTION);
    expect(html).not.toContain("Your Weldall administrator");
  });

  it("links a locked card to the assignments filtered by its first missing scope", () => {
    const html = cardMarkup({ canGrant: true });

    expect(html).toContain(`href="${ASSIGNMENTS_ROUTE}?scope=expenses:read"`);
    expect(html).toContain(">Grant it<");
    expect(html).not.toContain("Request access");
    // The reader can grant, so nothing tells them an administrator has to.
    expect(html).not.toContain("An administrator must grant");
    expect(html).not.toContain("Please grant the");
    expect(html).not.toContain(administrator);
  });

  it("puts the same filtered grant link on the denial surface", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice
        canGrant
        email={viewer}
        freshInstall={false}
        scopeKey={STATISTICS_SCOPE_KEY}
      />,
    );

    expect(html).toContain(`href="${ASSIGNMENTS_ROUTE}?scope=${STATISTICS_SCOPE_KEY}"`);
    expect(html).toContain(`Grant ${STATISTICS_SCOPE_KEY} in scope assignments`);
    expect(html).not.toContain("Copy request");
    expect(html).not.toContain("Please grant the");
    expect(html).not.toContain(administrator);
  });
});

describe("locked cards", () => {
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

/**
 * Every source file under `src/app`, so a rule can be checked across all surfaces. Scanned once:
 * the tree is a couple of hundred files, which costs seconds on a container overlay.
 */
let appSources: { path: string; text: string }[] | undefined;

function appSourceFiles(): { path: string; text: string }[] {
  if (!appSources) {
    const appDir = fileURLToPath(new URL("../src/app", import.meta.url));
    appSources = readdirSync(appDir, { recursive: true })
      .map((entry) => String(entry))
      .filter((entry) => entry.endsWith(".tsx") || entry.endsWith(".ts"))
      .map((path) => ({ path, text: readFileSync(join(appDir, path), "utf8") }));
  }
  return appSources;
}

/** The scan's own budget, so the first test to ask for it is not the one that times out. */
const SCAN_TIMEOUT = 60_000;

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
