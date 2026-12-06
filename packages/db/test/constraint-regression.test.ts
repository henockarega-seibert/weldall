import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const server = process.env.OIDC_TEST_SERVER_URL;
if (process.env.CI && process.env.CI !== "false" && !server)
  throw new Error(
    "OIDC_TEST_SERVER_URL is required in CI; PostgreSQL constraint regression tests must not skip.",
  );

// Pinned against a full `prisma migrate deploy` replay of packages/db/prisma/migrations.
// A migration that adds, drops or redefines a CHECK constraint must update this number.
const CHECK_CONSTRAINT_COUNT = 55;
const AUDIT_EVENT_TYPES = [
  "login.installation.completed",
  "login.provider.saved",
  "connector.configuration",
  "connector.lifecycle",
  "connector.request",
  "id_jag.issued",
  "id_jag.denied",
  "id_jag.failed",
  "machine_client.created",
  "machine_client.updated",
  "machine_client.deactivated",
  "machine_client.deleted",
  "machine_key.registered",
  "machine_key.revoked",
  "machine_access.replaced",
  "machine_token.issued",
  "machine_token.denied",
  "machine_token.failed",
  "user_scopes.created",
  "user_scopes.replaced",
  "user_scopes.deleted",
  "resource_scopes.created",
  "resource_scopes.replaced",
  "resource_scopes.deleted",
  "cli_settings.updated",
  "client_policy.updated",
  "skill.created",
  "skill.updated",
  "skill.deleted",
  "group_provider.created",
  "group_provider.updated",
  "group_provider.deleted",
  "group_provider.tested",
  "group_scopes.created",
  "group_scopes.replaced",
  "group_scopes.deleted",
  "iac.plan.generated",
  "iac.apply.succeeded",
  "iac.apply.denied",
  "iac.apply.failed",
  "iac.object.imported",
  "iac.object.unmanaged",
  "iac.state.moved",
];
const databaseName = `weldall_constraint_test_${randomUUID().replaceAll("-", "")}`;
const root = fileURLToPath(new URL("../../../", import.meta.url));
let prisma: PrismaClient | undefined;

describe.skipIf(!server)("database constraint regression (isolated real PostgreSQL)", () => {
  beforeAll(() => {
    execFileSync("psql", [
      server!,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `CREATE DATABASE "${databaseName}"`,
    ]);
    const url = new URL(server!);
    url.pathname = `/${databaseName}`;
    execFileSync(
      "pnpm",
      [
        "--filter",
        "@weldall/db",
        "exec",
        "prisma",
        "migrate",
        "deploy",
        "--schema",
        "prisma/schema.prisma",
      ],
      { cwd: root, env: { ...process.env, POSTGRES_URL: url.toString() }, stdio: "pipe" },
    );
    prisma = new PrismaClient({ datasourceUrl: url.toString() });
  }, 120000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (server)
      execFileSync("psql", [
        server,
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        `DROP DATABASE "${databaseName}"`,
      ]);
  });

  it("replays the migrations with exactly the pinned CHECK-constraint count", async () => {
    const rows = await prisma!.$queryRaw<Array<{ count: number }>>`
      SELECT count(*)::int AS count
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE c.contype = 'c' AND t.relkind = 'r' AND n.nspname = 'public'`;
    expect(rows[0]?.count).toBe(CHECK_CONSTRAINT_COUNT);
  });

  it("keeps the partial unique index that scopes connection names to their owner", async () => {
    const rows = await prisma!.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'Connection_personal_name_key'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('UNIQUE INDEX "Connection_personal_name_key"');
    expect(rows[0]!.indexdef).toContain('("ownerId", name)');
    expect(rows[0]!.indexdef).toContain(
      `WHERE ("accessMode" = 'OWNER_ONLY'::"ConnectionAccessMode")`,
    );
  });

  it("pins the AuditEvent event-type set without any chat values", async () => {
    const rows = await prisma!.$queryRaw<Array<{ definition: string }>>`
      SELECT pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conname = 'AuditEvent_event_type' AND contype = 'c'`;
    expect(rows).toHaveLength(1);
    const listed = [...rows[0]!.definition.matchAll(/'([^']+)'::text/g)].map((match) => match[1]!);
    expect(listed.filter((type) => type.startsWith("chat"))).toEqual([]);
    expect([...listed].sort()).toEqual([...AUDIT_EVENT_TYPES].sort());
  });
});
