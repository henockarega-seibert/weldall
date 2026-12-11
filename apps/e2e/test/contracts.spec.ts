import { expect, test, type Page } from "@playwright/test";

/**
 * The nine UX contracts the cycle-10 repairs shipped. Each test reads the rendered page and names
 * its contract, so a repair that reverts fails the integration run instead of shipping again.
 *
 * The suite is selected with the existing knob: `WELDALL_E2E_SPECS=contracts.spec.ts`. It needs no
 * service, route or environment variable the seeded stack does not already provide.
 */
const origin = "https://weldall.seibert.localdev";
const fixtureEmail = "alice@example.com";

// The stack serves its own CA; the readiness gate proves the trust chain separately.
test.use({ ignoreHTTPSErrors: true });

/** Signs in through the seeded development provider, the way the browser-side login works. */
async function signIn(page: Page) {
  // The button renders before React attaches its handler; the session probe marks interactivity.
  const sessionProbe = page.waitForResponse((response) =>
    response.url().includes("/api/auth/get-session"),
  );
  await page.goto(`${origin}/login`);
  await sessionProbe;
  await page.getByRole("button", { name: "Development login" }).click();
  await page.waitForURL((url) => url.hostname === "dev-idp.seibert.localdev");
  await page.fill("#email", fixtureEmail);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(
    (url) =>
      url.hostname === "weldall.seibert.localdev" &&
      !url.pathname.startsWith("/login") &&
      !url.pathname.startsWith("/api/auth"),
  );
}

/**
 * The admin shell's own sidebar, named by its landmark. The public header links `/admin` too, so a
 * locator that only says "a navigation holding an admin link" matches the public "Administration"
 * pill and passes while the admin shell never rendered.
 */
const adminNav = (page: Page) =>
  page.getByRole("navigation", { name: "Side navigation" }).locator('a[href^="/admin"]');

/** The public header's browse nav, which the admin shell never renders. */
const browseNav = (page: Page) => page.getByRole("navigation", { name: "Browse" });

/** The page's visible text on one line, so sentence counts cannot be thrown off by wrapping. */
async function bodyText(page: Page) {
  return (await page.locator("body").innerText()).replace(/\s+/g, " ");
}

function sentences(text: string, pattern: RegExp) {
  return text.split(/(?<=[.!?])\s+/).filter((sentence) => pattern.test(sentence));
}

/** The one table on the page that owns the given column header. */
function tableWithColumn(page: Page, name: RegExp) {
  return page.getByRole("table").filter({ has: page.getByRole("columnheader", { name }) });
}

/** The pager component, found by its next-page control rather than by its label. */
function pagers(page: Page) {
  return page
    .getByRole("navigation")
    .filter({ has: page.getByRole("button", { name: /next page/i }) });
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await page.goto(`${origin}/admin`);
  await expect(
    page.getByRole("navigation").locator('a[href="/admin/audit"]').first(),
    "admin-login: the seeded administrator did not reach the admin shell",
  ).toBeVisible();
});

test("audit-pager: the pager renders above the rows and the expander names the event", async ({
  page,
}) => {
  await page.goto(`${origin}/admin/audit`);
  const pager = pagers(page).first();
  await expect(pager, "audit-pager: /admin/audit renders no pager").toBeVisible();

  const firstRow = page.getByRole("row").nth(1);
  await expect(firstRow, "audit-pager: /admin/audit renders no audit row").toBeVisible();

  const pagerBox = await pager.boundingBox();
  const rowBox = await firstRow.boundingBox();
  if (!pagerBox || !rowBox) throw new Error("audit-pager: the pager or the first row has no box");
  expect(
    pagerBox.y,
    `audit-pager: the pager sits at y=${Math.round(pagerBox.y)}, below the first row at y=${Math.round(rowBox.y)}`,
  ).toBeLessThan(rowBox.y);

  const names = await page
    .getByRole("button", { name: /show details/i })
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.getAttribute("aria-label") ?? node.textContent ?? "").trim()),
    );
  expect(names.length, "audit-expander: /admin/audit renders no row expander").toBeGreaterThan(0);
  const longest = names.reduce((max, name) => Math.max(max, name.length), 0);
  expect(
    longest,
    `audit-expander: an expander is named with the whole row (${longest} characters), so its event is unreadable`,
  ).toBeLessThanOrEqual(60);
});

test("admin-404: one template answers a mistyped URL and a missing object", async ({ page }) => {
  const mistyped = await page.goto(`${origin}/admin/this-page-does-not-exist`);
  expect(mistyped?.status(), "admin-404: a mistyped admin URL does not answer 404").toBe(404);
  const mistypedHeadings = page.getByRole("heading", { level: 1 });
  await expect(
    mistypedHeadings,
    "admin-404: the mistyped admin URL renders more than one h1",
  ).toHaveCount(1);
  const mistypedHeading = (await mistypedHeadings.innerText()).trim();
  const mistypedTitle = (await page.title()).trim();
  expect(
    mistypedHeading,
    `admin-404: the mistyped admin URL is headed "${mistypedHeading}"`,
  ).toMatch(/not found/i);
  await expect(
    adminNav(page).first(),
    "admin-404: the 404 page drops the admin shell",
  ).toBeVisible();
  await expect(
    browseNav(page),
    "admin-404: the mistyped admin URL renders the public header instead of the admin shell",
  ).toHaveCount(0);

  const missing = await page.goto(`${origin}/admin/machines/does-not-exist`);
  expect(missing?.status(), "admin-404: a missing machine does not answer 404").toBe(404);
  const missingHeadings = page.getByRole("heading", { level: 1 });
  await expect(
    missingHeadings,
    "admin-404: the missing machine renders more than one h1, so the collection title is still presented",
  ).toHaveCount(1);
  const missingHeading = (await missingHeadings.innerText()).trim();
  expect(
    missingHeading,
    `admin-404: the missing machine is headed "${missingHeading}" instead of "${mistypedHeading}"`,
  ).toBe(mistypedHeading);
  expect(
    (await page.title()).trim(),
    "admin-404: the missing machine and the mistyped URL carry different document titles",
  ).toBe(mistypedTitle);

  // The same typo outside /admin keeps the public 404; the admin shell answers only its own paths.
  const publicMiss = await page.goto(`${origin}/this-page-does-not-exist`);
  expect(publicMiss?.status(), "admin-404: a mistyped public URL does not answer 404").toBe(404);
  await expect(
    browseNav(page).first(),
    "admin-404: a mistyped public URL lost the public header's browse nav",
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Side navigation" }),
    "admin-404: a mistyped public URL renders the admin shell",
  ).toHaveCount(0);
});

test("admin-scopes-total: /admin/scopes prints one total sentence", async ({ page }) => {
  await page.goto(`${origin}/admin/scopes`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.getByText(/in total/i).first(),
    "admin-scopes-total: /admin/scopes prints no total sentence",
  ).toBeVisible();
  const text = await bodyText(page);
  const totals = text.match(/in total/gi) ?? [];
  expect(
    totals.length,
    `admin-scopes-total: /admin/scopes prints ${totals.length} total sentences: ${sentences(text, /in total/i).join(" | ")}`,
  ).toBe(1);
});

test("admin-connectors-name: the h1 carries its nav label", async ({ page }) => {
  await page.goto(`${origin}/admin/connectors`);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading, "admin-connectors-name: /admin/connectors renders no h1").toHaveCount(1);
  const headingText = (await heading.innerText()).trim();
  const navLabel = (
    (await page
      .getByRole("navigation")
      .locator('a[href="/admin/connectors"]')
      .first()
      .textContent()) ?? ""
  ).trim();
  expect(
    navLabel,
    "admin-connectors-name: the admin nav holds no link to /admin/connectors",
  ).not.toBe("");
  expect(
    headingText,
    `admin-connectors-name: the h1 "${headingText}" differs from the nav label "${navLabel}"`,
  ).toBe(navLabel);
  const title = (await page.title()).trim();
  expect(
    title.startsWith(headingText),
    `admin-connectors-name: the document title "${title}" does not start with "${headingText}"`,
  ).toBe(true);
});

test("admin-create-verb: every admin collection offers one create verb", async ({ page }) => {
  const collections = [
    "/admin/assignments",
    "/admin/connections",
    "/admin/connectors",
    "/admin/login-providers",
    "/admin/machines",
    "/admin/resources",
    "/admin/scopes",
    "/admin/skills",
  ];
  const verbs = new Map<string, string>();
  for (const path of collections) {
    await page.goto(`${origin}${path}`);
    await expect(
      page.getByRole("heading", { level: 1 }),
      `admin-create-verb: ${path} renders no h1`,
    ).toBeVisible();
    const controls = page
      .getByRole("button", { name: /^(add|create|register|new)\b/i })
      .or(page.getByRole("link", { name: /^(add|create|register|new)\b/i }));
    const labels = (await controls.allInnerTexts()).map((label) => label.trim()).filter(Boolean);
    expect(
      labels.length,
      `admin-create-verb: ${path} offers ${labels.length} create controls (${labels.join(", ")}) instead of one`,
    ).toBe(1);
    const label = labels[0] ?? "";
    verbs.set(path, label.split(/\s+/)[0]?.toLowerCase() ?? "");
  }
  const distinct = [...new Set(verbs.values())];
  expect(
    distinct,
    `admin-create-verb: the collections use ${distinct.length} create verbs: ${[...verbs]
      .map(([path, verb]) => `${path}=${verb}`)
      .join(", ")}`,
  ).toHaveLength(1);
});

test("dialogs: each delete dialog names its object and its consequence", async ({ page }) => {
  // /admin/group-providers is the third surface in the contract, but the seeded deployment holds
  // no group provider, so no row exists to open its dialog from.
  const surfaces = [
    { noun: "scope", path: "/admin/scopes" },
    { noun: "connector", path: "/admin/connectors" },
  ];
  for (const surface of surfaces) {
    await page.goto(`${origin}${surface.path}`);
    const row = page.getByRole("row").nth(1);
    await expect(
      row,
      `dialogs: ${surface.path} renders no row, so its delete dialog cannot be opened`,
    ).toBeVisible();
    const name = ((await row.getByRole("rowheader").first().textContent()) ?? "").trim();
    expect(name, `dialogs: the first row on ${surface.path} names no object`).not.toBe("");

    const open = row.getByRole("button", { name: /^edit /i }).first();
    await expect(open, `dialogs: ${surface.path} offers no control to open the row`).toBeVisible();
    await open.click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog, `dialogs: ${surface.path} does not open its row dialog`).toBeVisible();
    await editDialog.getByRole("button", { name: `Delete ${surface.noun}` }).click();

    const confirmation = page.getByRole("alertdialog");
    await expect(
      confirmation,
      `dialogs: ${surface.path} does not open a delete confirmation`,
    ).toBeVisible();
    const copy = (await confirmation.innerText()).replace(/\s+/g, " ");
    expect(
      copy,
      `dialogs: the ${surface.noun} confirmation does not name "${name}": ${copy}`,
    ).toContain(name);
    expect(
      copy,
      `dialogs: the ${surface.noun} confirmation does not state the consequence: ${copy}`,
    ).toMatch(/cannot be undone|permanently|no longer|revokes?\b|removes?\b|invalidat/i);
  }
});

test("machine-key-headers: every key column header has a name", async ({ page }) => {
  await page.goto(`${origin}/admin/machines/machine-client-dev-expenses-reader`);
  const keyTable = tableWithColumn(page, /key id/i);
  await expect(keyTable, "machine-key-headers: the machine page renders no key table").toHaveCount(
    1,
  );
  const headers = await keyTable
    .getByRole("columnheader")
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.getAttribute("aria-label") ?? node.textContent ?? "").trim()),
    );
  expect(
    headers.length,
    "machine-key-headers: the key table renders no column headers",
  ).toBeGreaterThan(0);
  const unnamed = headers.filter((header) => header === "").length;
  expect(
    unnamed,
    `machine-key-headers: ${unnamed} of ${headers.length} key column headers have no name (${headers
      .map((header) => header || "<unnamed>")
      .join(", ")})`,
  ).toBe(0);
});

test("audit-key-id: the audit row names the key the machine page prints", async ({ page }) => {
  await page.goto(`${origin}/admin/machines/machine-client-dev-expenses-reader`);
  const keyTable = tableWithColumn(page, /key id/i);
  await expect(keyTable, "audit-key-id: the machine page renders no key table").toHaveCount(1);
  const keyRow = keyTable.getByRole("row").nth(1);
  await expect(keyRow, "audit-key-id: the machine page lists no registered key").toBeVisible();
  const keyId = (await keyRow.locator("td, th").first().innerText()).trim();
  expect(keyId, "audit-key-id: the machine page prints an empty key id").not.toBe("");

  // The Subject cell prints the key id under the token request, so the filtered rows
  // carry it without opening a row.
  await page.goto(`${origin}/admin/audit?eventType=machine_token.issued`);
  // The log hides routine token rows by default; the key id sits on exactly those rows.
  const showRoutineRows = page.getByRole("button", { name: /^Show \d+ routine token rows?$/ });
  await showRoutineRows.waitFor({ state: "visible", timeout: 15_000 }).catch(() => {});
  if (await showRoutineRows.isVisible().catch(() => false)) {
    await showRoutineRows.click();
  }
  await expect(
    page.getByText(keyId).first(),
    `audit-key-id: no audit row names the key "${keyId}" that the machine page prints`,
  ).toBeVisible();
});

test("skills-pager: the grid pages and prints the grant notice once", async ({ page }) => {
  await page.goto(`${origin}/skills`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(
    page.locator("article").first(),
    "skills-pager: /skills renders no skill card",
  ).toBeVisible();

  const pager = pagers(page).first();
  await expect(
    pager,
    "skills-pager: /skills renders no pager, so the grid is one endless page",
  ).toBeVisible();
  const cards = await page.locator("article").count();
  expect(
    cards,
    `skills-pager: /skills holds ${cards} cards in the DOM instead of one page`,
  ).toBeLessThanOrEqual(50);

  // The sentence, not the action link: the link repeats the words "grant the missing scopes" and
  // would count as a second notice while being the one action the sentence introduces.
  const noticeSentence = /so you can grant the missing scopes yourself/i;
  await expect(
    page.getByText(noticeSentence).first(),
    "skills-grant-notice: /skills prints no grant notice",
  ).toBeVisible();
  const notices = (await bodyText(page)).match(noticeSentence) ?? [];
  expect(
    notices.length,
    `skills-grant-notice: /skills prints the grant notice ${notices.length} times`,
  ).toBe(1);
});
