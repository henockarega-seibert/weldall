/**
 * First-run scenario for the fresh-installation stack (docker-compose.e2e-setup.yml).
 *
 * That stack migrates the database without seeding it, so LoginInstallation stays
 * UNINITIALIZED and Weldall has to open its installer. This is the one state the
 * seeded suite can never reach: there /login renders the development provider.
 */
import { expect, test, type Response } from "@playwright/test";

const weldall = "https://weldall.seibert.localdev";
/** Well-formed shape, so the server (not client validation) is what rejects it. */
const wrongToken = "x".repeat(43);

test("opens the installer on a fresh database and names the setup requirement", async ({
  page,
}) => {
  const login = await page.goto(`${weldall}/login`, { waitUntil: "domcontentloaded" });
  expect(login?.ok(), `${weldall}/login served HTTP ${login?.status() ?? "null"}`).toBe(true);

  // An installation that has not completed has no provider to sign in with.
  await expect(page).toHaveURL(`${weldall}/setup`);
  await expect(page.getByLabel("Operator setup token")).toBeVisible();
  await expect(page.getByLabel("First administrator email")).toBeVisible();
  await expect(page.getByLabel("Client ID")).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete installation" })).toBeVisible();
  // This stack configures both installer secrets, so the person at the keyboard
  // gets the form rather than the "Setup requires server configuration" gate.
  await expect(page.getByText("Setup requires server configuration")).toHaveCount(0);

  const fillInstaller = async () => {
    await page.getByLabel("Operator setup token").fill(wrongToken);
    await page.getByLabel("First administrator email").fill("alice@example.com");
    await page.getByLabel("Provider name").fill("Development identity provider");
    await page.getByLabel("Exact HTTPS issuer").fill("https://dev-idp.seibert.localdev");
    await page.getByLabel("Client ID").fill("weldall-dev");
    await page.getByLabel("Client secret").fill("not-the-configured-secret");
    await page.getByLabel("I trust this provider to assert email identities").check();
  };

  // SSR HTML arrives before React hydrates and these are controlled inputs, so a
  // fill or click that lands pre-hydration is wiped or swallowed. Retry the whole
  // fill-and-submit until the request actually reaches the server.
  let response: Response | null = null;
  await expect(async () => {
    await fillInstaller();
    const pending = page
      .waitForResponse(
        (candidate) =>
          candidate.url().endsWith("/api/auth/oidc/setup") &&
          candidate.request().method() === "POST",
        { timeout: 10_000 },
      )
      .catch(() => null);
    await page.getByRole("button", { name: "Complete installation" }).click();
    response = await pending;
    expect(response, "the installer form never posted to /api/auth/oidc/setup").not.toBeNull();
  }).toPass({ timeout: 90_000 });

  // A token that does not match the operator's value is rejected before any
  // provider discovery, so the installer has to name the requirement instead of
  // failing silently or pointing at the identity provider.
  const body = await response!.json().catch(() => null);
  expect(response!.status(), JSON.stringify(body)).toBe(400);
  expect(body).toMatchObject({ error: "setup_unauthorized" });
  await expect(page.getByText("Setup could not continue")).toBeVisible();
  await expect(page.getByText("The setup token does not match")).toBeVisible();
  // The rejected attempt did not install anything.
  await expect(page).toHaveURL(`${weldall}/setup`);
});
