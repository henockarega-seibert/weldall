import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const artifacts = process.env.PLAYWRIGHT_ARTIFACTS_DIR ?? "test-results";
// The seeded suite is exactly the three system scenarios. The fresh-installation
// stack runs the installer spec instead and sets this (docker-compose.e2e-setup.yml),
// so neither run can pick up the other stack's scenarios.
const specs = process.env.WELDALL_E2E_SPECS?.split(",")
  .map((spec) => spec.trim())
  .filter(Boolean) ?? ["system.spec.ts"];

export default defineConfig({
  testDir: "./test",
  testMatch: specs,
  // Blocks until every public dependency the suite talks to actually serves, and
  // fails the run naming the dependency, instead of letting the first test
  // discover it through a navigation or auth error.
  globalSetup: "./readiness-gate.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  // Explicit expect timeouts in the scenarios are unchanged; the readiness gate
  // above is what removes the cold-start timing they were compensating for.
  expect: { timeout: 30_000 },
  outputDir: join(artifacts, "playwright"),
  use: {
    trace: "off",
    screenshot: "off",
  },
  reporter: [["line"], ["junit", { outputFile: join(artifacts, "junit.xml") }]],
});
