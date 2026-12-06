# `@weldall/db`

Prisma schema, generated client, and the PostgreSQL migration history for Weldall.

`prisma/schema.prisma` is the source of truth for the data model.
`prisma/migrations/` is the source of truth for what deployed databases have run:
each subfolder is one applied step, replayed in order.

## Commands

| Command                                    | What it does                                             |
| ------------------------------------------ | -------------------------------------------------------- |
| `pnpm db:generate`                         | Regenerate the Prisma client from `prisma/schema.prisma` |
| `pnpm --filter @weldall/db migrate:deploy` | Apply pending migrations, using `POSTGRES_URL`           |
| `pnpm --filter @weldall/db reset:hard`     | Drop and rebuild a local database                        |

## Never edit migration SQL that has been applied

Prisma records every applied migration in the `_prisma_migrations` table together
with a checksum of its `migration.sql`. Editing a file that is already applied
breaks that checksum:

- `prisma migrate dev` treats the history as modified and asks to reset the database.
- `prisma migrate deploy` warns that migrations "have been modified since they were
  applied", on every deploy.
- Databases that already ran the old text never receive the new text, so the edit
  silently fixes nothing there — the opposite of what it looks like it does.

Fix the schema with a **new** migration and leave applied SQL byte-identical. If
the SQL in an applied migration turns out to be wrong, a later migration
normalises the result: `0016_normalize_audit_event_types` is the example in this
repository.

## The two `0015` folders

Two pull requests merged in sequence each added a migration numbered `0015`, and
both rewrote the same `AuditEvent_event_type` CHECK constraint:

| Folder                         | From                            | What it does                                                                                                      |
| ------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `0015_drop_chat`               | #103, removing the chat feature | Drops `ChatMessage`, `ChatThread` and `ChatSettings`, deletes the `chat_*` audit rows, and re-adds the constraint |
| `0015_oidc_login_installation` | #102, the OIDC login installer  | Creates `LoginInstallation` and `LoginProvider`, and re-adds the constraint                                       |

Prisma applies pending migrations in ascending folder-name order, comparing the
directory names lexicographically, so two folders sharing a number are decided by
the suffix: `d` sorts before `o`. The effective order is

```text
0015_drop_chat                 (d)
0015_oidc_login_installation   (o)
0016_normalize_audit_event_types
```

That tie-break has already caused one outage. `0015_drop_chat` was written
against a base that predates `0015_oidc_login_installation`, so its constraint
omitted `login.installation.completed` and `login.provider.saved`. A database
that had applied `0015_oidc_login_installation` first received `0015_drop_chat`
afterwards and failed on its existing login audit rows with `P3018` and
PostgreSQL `23514`, which then wedged every later deploy with `P3009`. #105
repaired the list in `0015_drop_chat`, so both `0015` constraints now allow the
same 34 event types, and added `0016_normalize_audit_event_types`, which runs
last and narrows the constraint to the 30 event types valid at that point. The
final state therefore no longer depends on the tie-break.

Renumbering, merging, or editing either `0015` folder is not an option: both are
applied in deployed databases, and their names and checksums are recorded. Any
further change to the constraint is another migration after `0016`, the way
`0017_managed_connectors` and `0023_client_policy_audit` add their event types.
The list the constraint must end up matching is `AUDIT_EVENT_TYPES` in
`apps/weldall/src/lib/audit.ts`.

The upgrade paths are covered by
`apps/weldall/test/login-installation.integration.test.ts`.
