#!/usr/bin/env node
/**
 * Capture the Weldall UI at desktop (1440px) and narrow (390px) widths from the
 * production e2e stack, so design work is judged against real rendering instead of
 * the source.
 *
 * Idempotent: it brings the compose stack up (and leaves it running — the caller
 * reaps it), logs in through the seeded development fixture, captures the fixed
 * route list, and writes `screenshots/manifest.json` mapping each route to its
 * files. Credential-entry and consent screens are never captured.
 *
 * Usage: playwright-gate run -- node apps/e2e/scripts/capture-screenshots.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
/** Factory run directory: screenshots and the host-only compose override land here. */
const runDir =
  process.env.WELDALL_CAPTURE_DIR ??
  "/Users/henock/Projects/_private/weldall/.factory/runs/F-20261206-043204-welddall-polish";
const outDir = join(runDir, "screenshots");
const overrideFile = join(runDir, "compose-override.yml");
const composeProject = process.env.COMPOSE_PROJECT_NAME ?? "weldall-capture";

// Port 80 is taken on this host, so only Caddy's TLS port is published.
const override = `services:
  caddy:
    ports:
      - "443:443"
`;

const services = [
  "postgres",
  "bootstrap",
  "caddy",
  "trust",
  "dev-idp",
  "expenses",
  "reports",
  "catcher",
  "weldall",
];

const baseUrl = "https://weldall.seibert.localdev";
/** Seeded development fixture (see apps/weldall/src/scripts/seed-login-fixture.ts). */
const fixtureEmail = "alice@example.com";

const viewports = {
  desktop: { width: 1440, height: 900 },
  narrow: { width: 390, height: 844 },
};

/** Captured before login: the login screen itself. */
const preLoginRoutes = ["/login"];
/** Captured as the fixture user. */
const authenticatedRoutes = [
  "/",
  "/skills",
  "/agents",
  "/apps",
  // The managed-connector screens live under /admin; there is no top-level
  // /connections or /connectors page (both 404 on this build).
  "/admin/connections",
  "/admin/connectors",
  "/admin/scopes",
  "/admin/resources",
  "/admin/machines",
  "/admin/audit",
  "/statistics",
];

const slug = (route) => (route === "/" ? "home" : route.replace(/^\//, "").replace(/\//g, "-"));

const compose = (...args) =>
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      join(repoRoot, "docker-compose.e2e.yml"),
      "-f",
      overrideFile,
      "-p",
      composeProject,
      ...args,
    ],
    { cwd: repoRoot, stdio: "inherit" },
  );

const log = (message) => console.log(`[capture] ${message}`);

async function login(page) {
  await page.getByRole("button", { name: "Development login" }).click();
  await page.waitForURL((url) => url.hostname === "dev-idp.seibert.localdev", { timeout: 60_000 });
  await page.fill("#email", fixtureEmail);
  await page.getByRole("button", { name: "Continue" }).click();
  // The identity provider hands the browser back to Weldall, which lands on /skills.
  await page.waitForURL(
    (url) => url.hostname === "weldall.seibert.localdev" && !url.pathname.startsWith("/login"),
    { timeout: 120_000 },
  );
  await page.waitForSelector('nav[aria-label="Browse"]', { timeout: 60_000 });
}

/**
 * Paint the whole document before a fullPage capture. Chromium captures beyond the
 * viewport without scrolling, so cards that were never in view stay unpainted and
 * the screenshot comes back half blank (/skills holds 101 cards). Scroll one
 * viewport at a time to the bottom, then back to the top.
 */
async function paintFullPage(page) {
  const viewportHeight = page.viewportSize().height;
  const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let top = 0; top < scrollHeight; top += viewportHeight) {
    await page.evaluate((y) => window.scrollTo(0, y), top);
    await page.waitForTimeout(50);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);
}

async function capture(page, route, viewportName) {
  const response = await page.goto(`${baseUrl}${route}`, {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
  });
  // Routes render server-side; networkidle only waits out late client fetches, and a
  // page that keeps polling must not hang the run.
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  const status = response?.status() ?? 0;
  if (status >= 400) throw new Error(`${route} served HTTP ${status}`);
  const file = `${viewportName}-${slug(route)}.png`;
  await paintFullPage(page);
  await page.screenshot({ path: join(outDir, file), fullPage: true });
  const pathname = new URL(page.url()).pathname;
  log(`${route} -> ${file} (${status}${pathname === route ? "" : `, landed on ${pathname}`})`);
  return { file, status, pathname };
}

async function main() {
  await mkdir(outDir, { recursive: true });
  await writeFile(overrideFile, override, "utf8");

  log(`starting stack (project ${composeProject})`);
  compose("up", "--build", "-d", "--wait", "--wait-timeout", "1800", ...services);

  const browser = await chromium.launch({
    args: [
      // Resolve the e2e hostnames without touching /etc/hosts.
      "--host-resolver-rules=MAP weldall.seibert.localdev 127.0.0.1, " +
        "MAP dev-idp.seibert.localdev 127.0.0.1, " +
        "MAP expenses.seibert.localdev 127.0.0.1",
    ],
  });

  const routes = {};
  const screenshots = [];
  try {
    for (const [viewportName, viewport] of Object.entries(viewports)) {
      const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport });
      const page = await context.newPage();

      for (const route of preLoginRoutes) {
        const shot = await capture(page, route, viewportName);
        (routes[route] ??= {})[viewportName] = shot.file;
        screenshots.push({ route, viewport: viewportName, ...shot });
      }

      log(`logging in as the seeded fixture at ${viewport.width}px`);
      await login(page);

      for (const route of authenticatedRoutes) {
        const shot = await capture(page, route, viewportName);
        (routes[route] ??= {})[viewportName] = shot.file;
        screenshots.push({ route, viewport: viewportName, ...shot });
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const manifestPath = join(outDir, "manifest.json");
  await writeFile(
    manifestPath,
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseUrl,
        fixtureEmail,
        viewports,
        // route -> { desktop, narrow }
        routes,
        screenshots,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  log(`captured ${screenshots.length} screenshots`);
  log(`manifest: ${manifestPath}`);
}

await main();
