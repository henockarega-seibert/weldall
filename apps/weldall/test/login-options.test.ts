import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { explainedLoginError, loginErrorMessage } from "../src/lib/login-error-messages";

// The confirmation is built from a session this static import has none for.
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession: () => ({ data: null }) } }));

import { loginConfirmation } from "../src/app/login/login-options";

const generic = "Login failed. Please retry or contact your administrator.";

describe("login error message", () => {
  it("explains an Entra ID account without a verified email", () => {
    expect(loginErrorMessage("entra_email_unverified")).toBe(
      "Microsoft Entra ID did not confirm a verified email address for your account. Ask your administrator to check the optional claims of the Weldall app registration and the email address of your account.",
    );
  });

  it("explains that Entra ID guest accounts are denied", () => {
    expect(loginErrorMessage("entra_guest_denied")).toBe(
      "Guest accounts cannot sign in. Sign in with a member account of your organization.",
    );
  });

  it("explains a missing Entra ID acct claim", () => {
    expect(loginErrorMessage("entra_claims_missing")).toBe(
      "Microsoft Entra ID did not send the acct claim Weldall needs. Ask your administrator to add the optional claim acct to the Weldall app registration.",
    );
  });

  it.each([
    "unverified_identity",
    "email_domain_denied",
    "session_unavailable",
    "",
    null,
    "toString",
    "__proto__",
    "constructor",
    "hasOwnProperty",
    "ENTRA_GUEST_DENIED",
    " entra_guest_denied",
  ])("keeps the generic message for %j", (code) => {
    expect(loginErrorMessage(code)).toBe(generic);
  });
});

/** S39: the confirmation names the account and states one next step. */
describe("login confirmation", () => {
  it("names the account", () => {
    expect(loginConfirmation("alice@example.com")).toContain("Logged in as alice@example.com.");
  });

  it("states exactly one next step", () => {
    const sentences = loginConfirmation("alice@example.com").split(/(?<=\.)\s+/);
    expect(sentences).toHaveLength(2);
    expect(sentences[1]).toMatch(/^Next, \S.*\.$/);
  });

  it("names the account the session belongs to", () => {
    const source = readFileSync(
      new URL("../src/app/login/login-options.tsx", import.meta.url),
      "utf8",
    ).replace(/\s+/g, " ");
    expect(source).toContain(
      'queueOperationSuccess(loginConfirmation(session.data.user.email), "auth-login")',
    );
  });
});

describe("explained login error", () => {
  it.each(["entra_email_unverified", "entra_guest_denied", "entra_claims_missing"])(
    "allowlists %s",
    (code) => {
      expect(explainedLoginError(code)).toBe(code);
    },
  );

  it.each([
    "unverified_identity",
    "setup_email_mismatch",
    "",
    null,
    undefined,
    "__proto__",
    "ENTRA_GUEST_DENIED",
    " entra_guest_denied",
    "<script>alert(1)</script>",
    ["entra_guest_denied"],
    ["entra_guest_denied", "entra_claims_missing"],
  ])("rejects %j", (code) => {
    expect(explainedLoginError(code)).toBeUndefined();
  });
});
