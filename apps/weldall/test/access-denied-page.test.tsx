import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
  requireAdminUser: vi.fn(),
  adminAssignments: vi.fn(),
  verifiedUsers: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@weldall/db", () => ({
  STATISTICS_SCOPE_KEY: "weldall:statistics",
  db: {
    emailScopeAssignment: { findMany: mocks.adminAssignments },
    user: { findMany: mocks.verifiedUsers },
  },
}));
vi.mock("@/server/admin/service", () => ({
  ADMIN_SCOPE_KEY: "weldall:administer",
  requireAdminUser: mocks.requireAdminUser,
  // The real helper lowercases both sides; the count only decides the fresh-install copy.
  countVerifiedAdminEmails: (assigned: string[], verified: string[]) => {
    const verifiedEmails = new Set(verified.map((address) => address.trim().toLowerCase()));
    return new Set(
      assigned
        .map((address) => address.trim().toLowerCase())
        .filter((address) => verifiedEmails.has(address)),
    ).size;
  },
}));

// The real PublicPage is an async server component that resolves the session, so the test
// renders the shell it wraps the page in instead.
vi.mock("../src/app/_components/public-page", () => ({
  PublicPage: ({ children }: { children?: React.ReactNode }) => (
    <div className="public-page">
      <header className="directory-header" />
      <main className="public-page-main">{children}</main>
    </div>
  ),
}));

import { STATISTICS_SCOPE_KEY } from "@weldall/db";
import { ADMIN_SCOPE_KEY, requireAdminUser } from "@/server/admin/service";
import AccessDeniedPage, {
  AccessDeniedNotice,
  ADMIN_DENIAL,
  dynamic,
  metadata,
} from "../src/app/access-denied/page";

const viewer = "sam@example.com";
const viewerId = "user-sam";
const administrator = "admin@example.com";

function signedIn() {
  mocks.getSession.mockResolvedValue({ user: { id: viewerId, email: viewer } });
}

function adminSession() {
  mocks.requireAdminUser.mockResolvedValue({ id: viewerId, email: viewer });
}

function adminsExist(emails: string[] = [administrator]) {
  mocks.adminAssignments.mockResolvedValue(emails.map((address) => ({ normalizedEmail: address })));
  mocks.verifiedUsers.mockResolvedValue(emails.map((address) => ({ email: address })));
}

async function render() {
  return renderToStaticMarkup(await AccessDeniedPage());
}

beforeEach(() => {
  mocks.getSession.mockReset().mockResolvedValue(null);
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("redirect");
  });
  mocks.requireAdminUser.mockReset().mockRejectedValue(new Error("FORBIDDEN"));
  mocks.adminAssignments.mockReset().mockResolvedValue([]);
  mocks.verifiedUsers.mockReset().mockResolvedValue([]);
});

describe("access denied page", () => {
  it("renders inside the directory shell", async () => {
    signedIn();
    adminsExist();
    const html = await render();
    const main = html.indexOf('class="public-page-main"');

    expect(html).toContain('class="public-page"');
    expect(html).toContain('class="directory-header"');
    expect(main).toBeGreaterThan(-1);
    expect(html.indexOf("Administrator access required")).toBeGreaterThan(main);
  });

  it("keeps the heading and the sign out button", async () => {
    signedIn();
    adminsExist();
    const html = await render();

    expect(html).toContain("Administrator access required");
    expect(html).toContain("Sign out");
  });

  it("names the missing scope and says an administrator must grant it", async () => {
    signedIn();
    adminsExist();
    const html = await render();

    expect(html).toContain("weldall:administer");
    expect(html).toContain("An administrator must grant it");
    expect(html).not.toContain("bootstrap");
  });

  it("links back to the skill directory", async () => {
    signedIn();
    adminsExist();

    expect(await render()).toContain('href="/skills"');
  });

  it("sets the tab title", () => {
    expect(metadata.title).toBe("Access denied");
  });

  it("renders one request line from the session email and the fixed scope key", async () => {
    signedIn();
    adminsExist();
    const html = await render();

    expect(html).toContain(
      `Please grant the weldall:administer scope to ${viewer} so I can open /admin. ` +
        "Send this to a Weldall administrator.",
    );
    expect(html.split("Please grant the").length - 1).toBe(1);
  });

  it("names the role and never the administrator who holds the scope", async () => {
    signedIn();
    adminsExist();
    const html = await render();

    expect(html).toContain("a Weldall administrator");
    expect(html).not.toContain(administrator);
  });

  it("takes no page props, so no query parameter can reach the request line", () => {
    expect(AccessDeniedPage).toHaveLength(0);
  });

  it("explains the setup flow when no administrator exists", async () => {
    signedIn();
    adminsExist([]);
    // The fresh-install copy is rendered by the server component, never by a client bundle.
    expect(Object.prototype.toString.call(AccessDeniedPage)).toBe("[object AsyncFunction]");
    expect(dynamic).toBe("force-dynamic");
    const html = await render();

    expect(html).toContain("no administrator yet");
    expect(html).toContain("created by the setup flow");
    expect(html).toContain("weldall:administer");
    expect(html).toContain('href="/skills"');
    expect(html).not.toContain("bootstrap");
    expect(html).not.toContain("Please grant the");
  });

  it("keeps the denial page for an administrator as a preview of the denied screen", async () => {
    signedIn();
    adminsExist();
    adminSession();

    const html = await render();

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain("this is the page a person without");
    expect(html).toContain("Administrator access required");
  });

  it("renders the denial when the guard refuses the session", async () => {
    signedIn();
    adminsExist();
    const html = await render();

    expect(mocks.requireAdminUser).toHaveBeenCalledWith(viewerId);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(html).toContain("Administrator access required");
  });

  it("takes the scope it shows from the guard, and names no scope of its own", () => {
    // The guard is held by reference, so the page cannot consult a lookalike.
    expect(ADMIN_DENIAL.guard).toBe(requireAdminUser);
    expect(ADMIN_DENIAL.scopeKey).toBe(ADMIN_SCOPE_KEY);
    expect(ADMIN_DENIAL.route).toBe("/admin");
  });

  it("shows the scope key the guard exports, not a literal in the page", async () => {
    vi.resetModules();
    vi.doMock("@/server/admin/service", () => ({
      ADMIN_SCOPE_KEY: "test:administer",
      requireAdminUser: () => Promise.reject(new Error("FORBIDDEN")),
      countVerifiedAdminEmails: () => 0,
    }));
    signedIn();
    const page = await import("../src/app/access-denied/page");
    const html = renderToStaticMarkup(await page.default());
    vi.doUnmock("@/server/admin/service");
    vi.resetModules();

    expect(html).toContain("test:administer");
    expect(html).not.toContain("weldall:administer");
  });

  it("redirects a signed-out visitor to the login page", async () => {
    await expect(AccessDeniedPage()).rejects.toThrow("redirect");

    expect(mocks.redirect).toHaveBeenCalledWith("/login");
  });

  it("renders the statistics denial with its own scope key and the same link", () => {
    const html = renderToStaticMarkup(
      <AccessDeniedNotice email={viewer} freshInstall={false} scopeKey={STATISTICS_SCOPE_KEY} />,
    );

    expect(html).toContain("Statistics access required");
    expect(html).toContain("weldall:statistics");
    expect(html).toContain("a Weldall administrator");
    expect(html).toContain('href="/skills"');
    expect(html).not.toContain("weldall:administer");
  });
});
