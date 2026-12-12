import { db, Prisma } from "@weldall/db";
import { z } from "zod";
import { skillMcpDependenciesSchema } from "@weldall/sdk/mcp";
import {
  AUDIT_EVENT_TYPES,
  type AuditActorType,
  type AuditEventDto,
  type AuditEventType,
  type AuditOutcome,
  type AuditReasonCode,
} from "../../lib/audit";
import { auditEventCopy } from "../../lib/audit-event-labels";
import { requestIdentifiers } from "../observability/http";
import { CLIENT_POLICY_FIELDS } from "../policy/client-policy";

export { AUDIT_EVENT_TYPES } from "../../lib/audit";
export type { AuditEventDto, AuditEventType } from "../../lib/audit";

export const AUDIT_SCHEMA_VERSION = 1;

const identifierPattern = /^[A-Za-z0-9._:-]{1,128}$/;
const safeText = z
  .string()
  .trim()
  .min(1)
  .max(2_000)
  .regex(/^[^\u0000-\u001f\u007f]+$/);
const stringArray = z.array(z.string().min(1).max(2_000)).max(100);
const scopeArray = z.array(z.string().min(1).max(160)).max(100);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const source = z.enum(["admin_api", "weldall_up", "static_manifest_import", "migration"]);
const mutationSource = z.enum(["admin_api", "weldall_up", "static_manifest_import"]);

const idJagRequestedMetadata = {
  audience: z.string().max(2_000).nullable(),
  resource: z.string().max(2_000).nullable(),
  requestedScopes: scopeArray,
};
const idJagIssuedMetadata = z
  .object({
    ...idJagRequestedMetadata,
    audience: z.string().min(1).max(2_000),
    resource: z.string().min(1).max(2_000),
    grantedScopes: scopeArray.min(1),
    targetClientId: z.string().min(1).max(200),
    jti: z.string().min(1).max(128),
    issuedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    kid: z.string().min(1).max(200),
  })
  .strict();
const idJagDeniedMetadata = z.object(idJagRequestedMetadata).strict();
const idJagFailedMetadata = z.object(idJagRequestedMetadata).strict();
const machineClientMetadata = z
  .object({
    clientId: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    enabled: z.boolean(),
    version: z.number().int().positive(),
    source: mutationSource.optional(),
  })
  .strict();
const machineKeyMetadata = z
  .object({
    clientId: z.string().min(1).max(128),
    kid: z.string().min(1).max(128),
    thumbprint: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    revokedAt: z.string().datetime().nullable(),
    source: mutationSource.optional(),
  })
  .strict();
const machineAccessMetadata = z
  .object({
    clientId: z.string().min(1).max(128),
    beforeResources: stringArray,
    afterResources: stringArray,
    beforeScopes: scopeArray,
    afterScopes: scopeArray,
    versionBefore: z.number().int().nonnegative(),
    versionAfter: z.number().int().positive(),
    source: mutationSource.optional(),
  })
  .strict();
const machineTokenRequestedMetadata = z
  .object({
    clientId: z.string().min(1).max(128).nullable(),
    kid: z.string().min(1).max(128).nullable(),
    audience: z.string().max(2_000).nullable(),
    requestedScopes: scopeArray,
  })
  .strict();
const machineTokenIssuedMetadata = machineTokenRequestedMetadata.extend({
  clientId: z.string().min(1).max(128),
  kid: z.string().min(1).max(128),
  audience: z.string().min(1).max(2_000),
  grantedScopes: scopeArray.min(1),
  jti: z.string().min(1).max(128),
  issuedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
});

const iacMetadata = z.object({}).passthrough();

const userScopesMetadata = z
  .object({
    normalizedEmail: z.string().email().max(320),
    beforeScopes: scopeArray,
    afterScopes: scopeArray,
    addedScopes: scopeArray,
    removedScopes: scopeArray,
    source: z.enum([
      "admin_api",
      "weldall_up",
      "static_manifest_import",
      "scope_delete_cascade",
      "deployment_bootstrap",
    ]),
    versionBefore: z.number().int().nonnegative(),
    versionAfter: z.number().int().positive(),
  })
  .strict();

const resourceSnapshot = z
  .object({
    key: z.string().min(1).max(120),
    resourceIdentifier: z.string().min(1).max(2_000),
    authorizationServer: z.string().min(1).max(2_000),
    downstreamClientId: z.string().min(1).max(200),
    scopeKeys: scopeArray,
    requestPrefixes: stringArray,
    enabled: z.boolean(),
    skillDiscoveryEnabled: z.boolean(),
    // Absent in events written before agent discovery existed.
    agentDiscoveryEnabled: z.boolean().optional(),
    // Absent in events written before app discovery existed.
    appDiscoveryEnabled: z.boolean().optional(),
    ownerId: z.string().min(1).max(320),
    version: z.number().int().positive(),
  })
  .strict();
const scopeSnapshot = z
  .object({
    key: z.string().min(1).max(160),
    description: z.string().min(1).max(500),
    isSystem: z.boolean(),
    version: z.number().int().positive(),
  })
  .strict();
const registeredResourceMetadata = z
  .object({
    entityType: z.literal("registered_resource"),
    source,
    resourceIdentifier: z.string().min(1).max(2_000),
    before: resourceSnapshot.nullable(),
    after: resourceSnapshot.nullable(),
    addedScopes: scopeArray,
    changedScopes: scopeArray,
    removedScopes: scopeArray,
    contentDigest: digest,
  })
  .strict();
const scopeDefinitionMetadata = z
  .object({
    entityType: z.literal("scope_definition"),
    source,
    resourceIdentifier: z.null(),
    before: scopeSnapshot.nullable(),
    after: scopeSnapshot.nullable(),
    addedScopes: scopeArray,
    changedScopes: scopeArray,
    removedScopes: scopeArray,
    contentDigest: digest,
  })
  .strict();
const resourceScopesMetadata = z.discriminatedUnion("entityType", [
  registeredResourceMetadata,
  scopeDefinitionMetadata,
]);

const cliSettingsMetadata = z
  .object({
    before: z
      .object({
        appendixSha256: digest,
        logoUrl: z.union([z.literal(""), z.string().url().max(2_000)]),
        darkLogoUrl: z.union([z.literal(""), z.string().url().max(2_000)]).optional(),
        version: z.number().int().positive(),
      })
      .strict(),
    after: z
      .object({
        appendixSha256: digest,
        logoUrl: z.union([z.literal(""), z.string().url().max(2_000)]),
        darkLogoUrl: z.union([z.literal(""), z.string().url().max(2_000)]).optional(),
        version: z.number().int().positive(),
      })
      .strict(),
  })
  .strict();
// Digests and field names only: the policy content, including internal instructions, stays in
// the IaC repository.
const clientPolicyChange = {
  beforeSha256: digest.nullable(),
  afterSha256: digest.nullable(),
  changedFields: z.array(z.enum(CLIENT_POLICY_FIELDS)),
  source: mutationSource,
};
const clientPolicyMetadata = z.discriminatedUnion("target", [
  z
    .object({
      target: z.literal("group"),
      providerId: z.string().min(1).max(191),
      providerKey: z.string().min(1).max(120),
      groupId: z.string().min(1).max(191),
      ...clientPolicyChange,
    })
    .strict(),
  z.object({ target: z.literal("default"), ...clientPolicyChange }).strict(),
]);
const skillVisibility = z.enum(["DEFAULT", "HIDDEN_IF_UNALLOWED"]);
const skillMeta = z
  .object({
    tags: z.array(z.string()).optional(),
    owner: z.string().optional(),
    appearance: z.record(z.string(), z.string()).optional(),
  })
  .strict()
  .nullable();
const skillSnapshot = z
  .object({
    mcpDependencies: skillMcpDependenciesSchema.optional(),
    title: z.string().min(1).max(200),
    requiredScopes: scopeArray,
    visibility: skillVisibility,
    meta: skillMeta,
    lastUpdatedAt: z.string().nullable(),
    contentSha256: digest,
    version: z.number().int().positive(),
  })
  .strict();
const skillCreatedMetadata = z
  .object({
    mcpDependencies: skillMcpDependenciesSchema.optional(),
    slug: z.string().min(1).max(120),
    title: z.string().min(1).max(200),
    requiredScopes: scopeArray,
    visibility: skillVisibility,
    meta: skillMeta,
    lastUpdatedAt: z.string().nullable(),
    contentSha256: digest,
    version: z.number().int().positive(),
  })
  .strict();
const skillUpdatedMetadata = z
  .object({
    slug: z.string().min(1).max(120),
    before: skillSnapshot,
    after: skillSnapshot,
  })
  .strict();
const skillDeletedMetadata = skillCreatedMetadata;
const providerMetadata = z
  .object({
    providerKey: z.string().min(1).max(120),
    adapterType: z.enum(["management-api-v1", "entra-id"]),
    baseUrl: z.string().url().max(2_000),
    tenantId: z.string().max(100).optional(),
    clientId: z.string().max(100).optional(),
    enabled: z.boolean(),
    version: z.number().int().positive(),
    credentialChanged: z.boolean(),
  })
  .strict();
const providerTestedMetadata = providerMetadata.extend({
  version: z.number().int().nonnegative(),
  persisted: z.boolean(),
  status: z.enum(["ok", "failed"]),
  latencyMs: z.number().int().nonnegative(),
  groupCount: z.number().int().nonnegative().nullable(),
});
const groupScopesMetadata = z
  .object({
    providerId: z.string().min(1).max(191),
    providerKey: z.string().min(1).max(120),
    groupId: z.string().min(1).max(191),
    beforeScopes: scopeArray,
    afterScopes: scopeArray,
    addedScopes: scopeArray,
    removedScopes: scopeArray,
    source: z.enum(["admin_api", "weldall_up", "static_manifest_import", "scope_delete_cascade"]),
    versionBefore: z.number().int().nonnegative(),
    versionAfter: z.number().int().positive(),
  })
  .strict();

const connectorMetadata = z
  .object({
    operation: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/),
    provider: z.string().max(40).optional(),
    method: z
      .string()
      .regex(/^[A-Z]{1,20}$/)
      .optional(),
    connectorKey: z.string().max(120).optional(),
    toolName: z.string().max(64).optional(),
    ownerId: z.string().max(191).optional(),
    authorizationSource: z.enum(["owner", "scope"]).optional(),
    actorType: z.enum(["user", "machine"]).optional(),
    actorId: z.string().max(191).optional(),
    clientId: z.string().max(191).optional(),
    keyId: z.string().max(191).optional(),
    keyThumbprint: z.string().max(128).optional(),
    connectionId: z.string().max(191).optional(),
    connectionKey: z.string().max(120).optional(),
    credentialManagerId: z.string().max(191).optional(),
    outcome: z.enum(["success", "denied", "failed"]).optional(),
    requestFingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    connectorId: z.string().max(128).optional(),
    accountId: z.string().max(320).optional(),
    durationMs: z.number().nonnegative().optional(),
    status: z.number().int().optional(),
  })
  .strict();

const auditExportQuery = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  eventType: z.enum(AUDIT_EVENT_TYPES).optional(),
  outcome: z.enum(["success", "denied", "failed"]).optional(),
  email: z.string().max(320).optional(),
  userId: z.string().max(320).optional(),
  subject: z.string().max(320).optional(),
  sort: z.enum(["occurredAt.asc", "occurredAt.desc"]).default("occurredAt.desc"),
});

/** The export records itself; the vocabulary in `lib/audit.ts` owns this member. */
export const AUDIT_EXPORT_EVENT_TYPE = "audit.exported";

/** What a reader needs to reconcile the file with the screen: the filters and how many rows left. */
const auditExportMetadata = z
  .object({ filters: auditExportQuery, rowCount: z.number().int().nonnegative() })
  .strict();

const metadataSchemas = {
  "audit.exported": auditExportMetadata,
  "connector.configuration": connectorMetadata,
  "connector.lifecycle": connectorMetadata,
  "connector.request": connectorMetadata,
  "id_jag.issued": idJagIssuedMetadata,
  "id_jag.denied": idJagDeniedMetadata,
  "id_jag.failed": idJagFailedMetadata,
  "login.provider.saved": z
    .object({
      providerId: z.string().uuid(),
      versionBefore: z.number().int().nonnegative(),
      versionAfter: z.number().int().positive(),
      enabledBefore: z.boolean(),
      enabledAfter: z.boolean(),
      secretChanged: z.boolean(),
    })
    .strict(),
  "login.installation.completed": z
    .object({ providerId: z.string().uuid(), scopes: scopeArray })
    .strict(),
  "machine_client.created": machineClientMetadata,
  "machine_client.updated": machineClientMetadata,
  "machine_client.deactivated": machineClientMetadata,
  "machine_client.deleted": machineClientMetadata,
  "machine_key.registered": machineKeyMetadata,
  "machine_key.revoked": machineKeyMetadata,
  "machine_access.replaced": machineAccessMetadata,
  "machine_token.issued": machineTokenIssuedMetadata,
  "machine_token.denied": machineTokenRequestedMetadata,
  "machine_token.failed": machineTokenRequestedMetadata,
  "user_scopes.created": userScopesMetadata,
  "user_scopes.replaced": userScopesMetadata,
  "user_scopes.deleted": userScopesMetadata,
  "resource_scopes.created": resourceScopesMetadata,
  "resource_scopes.replaced": resourceScopesMetadata,
  "resource_scopes.deleted": resourceScopesMetadata,
  "cli_settings.updated": cliSettingsMetadata,
  "client_policy.updated": clientPolicyMetadata,
  "skill.created": skillCreatedMetadata,
  "skill.updated": skillUpdatedMetadata,
  "skill.deleted": skillDeletedMetadata,
  "group_provider.created": providerMetadata,
  "group_provider.updated": providerMetadata,
  "group_provider.deleted": providerMetadata,
  "group_provider.tested": providerTestedMetadata,
  "group_scopes.created": groupScopesMetadata,
  "group_scopes.replaced": groupScopesMetadata,
  "group_scopes.deleted": groupScopesMetadata,
  "iac.plan.generated": iacMetadata,
  "iac.apply.succeeded": iacMetadata,
  "iac.apply.denied": iacMetadata,
  "iac.apply.failed": iacMetadata,
  "iac.object.imported": iacMetadata,
  "iac.object.unmanaged": iacMetadata,
  "iac.state.moved": iacMetadata,
} satisfies Record<AuditEventType, z.ZodType>;

const auditInputSchema = z
  .object({
    eventType: z.enum(AUDIT_EVENT_TYPES),
    actorType: z.enum(["user", "oauth_client", "machine", "anonymous"]),
    actorId: safeText,
    actorEmail: z.string().email().max(320).optional(),
    clientId: z.string().min(1).max(200).optional(),
    requestId: z.string().regex(identifierPattern),
    correlationId: z.string().regex(identifierPattern).optional(),
    deduplicationKey: z.string().min(1).max(300).optional(),
    outcome: z.enum(["success", "denied", "failed"]),
    reasonCode: z
      .enum([
        "invalid_client",
        "invalid_resource",
        "scope_not_granted",
        "invalid_dpop_proof",
        "replay_detected",
        "invalid_grant",
        "invalid_request",
        "internal_error",
        "audit_store_unavailable",
      ])
      .optional(),
    subjectType: z.string().min(1).max(100).optional(),
    subjectId: safeText.optional(),
    metadata: z.unknown(),
  })
  .strict()
  .superRefine((event, context) => {
    if ((event.subjectType === undefined) !== (event.subjectId === undefined)) {
      context.addIssue({
        code: "custom",
        message: "subjectType and subjectId must be paired",
      });
    }
    if ((event.outcome === "success") !== (event.reasonCode === undefined)) {
      context.addIssue({
        code: "custom",
        message: "Only denied or failed events need a reason",
      });
    }
  });

export interface AuditEventInput {
  eventType: AuditEventType;
  actorType: AuditActorType;
  actorId: string;
  actorEmail?: string;
  clientId?: string;
  requestId: string;
  correlationId?: string;
  deduplicationKey?: string;
  outcome: AuditOutcome;
  reasonCode?: AuditReasonCode;
  subjectType?: string;
  subjectId?: string;
  metadata: unknown;
}

export interface AuditWriter {
  write(event: AuditEventInput, transaction?: Prisma.TransactionClient): Promise<void>;
}

export const prismaAuditWriter: AuditWriter = {
  async write(input, transaction) {
    const event = auditInputSchema.parse(input);
    const metadata = metadataSchemas[event.eventType].parse(event.metadata);
    const client = transaction ?? db;
    await client.auditEvent.create({
      data: {
        schemaVersion: AUDIT_SCHEMA_VERSION,
        eventType: event.eventType,
        actorType: event.actorType,
        actorId: event.actorId,
        ...(event.actorEmail ? { actorEmail: event.actorEmail.trim().toLowerCase() } : {}),
        ...(event.clientId ? { clientId: event.clientId } : {}),
        requestId: event.requestId,
        ...(event.correlationId ? { correlationId: event.correlationId } : {}),
        ...(event.deduplicationKey ? { deduplicationKey: event.deduplicationKey } : {}),
        outcome: event.outcome,
        ...(event.reasonCode ? { reasonCode: event.reasonCode } : {}),
        ...(event.subjectType ? { subjectType: event.subjectType } : {}),
        ...(event.subjectId ? { subjectId: event.subjectId } : {}),
        metadata: metadata as Prisma.InputJsonObject,
      },
    });
  },
};

export async function listAuditEvents(input: {
  page: number;
  pageSize: number;
  from?: Date | undefined;
  to?: Date | undefined;
  eventType?: AuditEventType | undefined;
  outcome?: AuditOutcome | undefined;
  email?: string | undefined;
  subject?: string | undefined;
  relatedUser?: { actorId: string; assignmentId?: string | undefined } | undefined;
  sort: "occurredAt.asc" | "occurredAt.desc";
}): Promise<{ items: AuditEventRecord[]; total: number }> {
  const filters: Prisma.AuditEventWhereInput[] = [];
  if (input.email?.trim()) {
    filters.push({
      OR: [
        { actorEmail: { contains: input.email.trim(), mode: "insensitive" } },
        {
          metadata: {
            path: ["normalizedEmail"],
            string_contains: input.email.trim().toLowerCase(),
          },
        },
      ],
    });
  }
  if (input.subject?.trim()) {
    const subject = input.subject.trim();
    filters.push({
      OR: [
        { actorEmail: { contains: subject, mode: "insensitive" } },
        { actorId: { contains: subject, mode: "insensitive" } },
        { clientId: { contains: subject, mode: "insensitive" } },
        { subjectId: { contains: subject, mode: "insensitive" } },
        // The label the cell prints is read from one of these fields, so the filter reads them
        // too: a search for the name on screen finds the row that shows it.
        ...SUBJECT_LABEL_PATHS.map((path) => ({
          metadata: { path, string_contains: subject },
        })),
        // A row labelled only with the noun for its subject type is found by that noun.
        ...Object.entries(subjectTypeNames)
          .filter(([, name]) => name.toLowerCase().includes(subject.toLowerCase()))
          .map(([subjectType]) => ({ subjectType })),
      ],
    });
  }
  if (input.relatedUser) {
    filters.push({
      OR: [
        { actorType: "user", actorId: input.relatedUser.actorId },
        ...(input.relatedUser.assignmentId
          ? [
              {
                subjectType: "email_scope_assignment",
                subjectId: input.relatedUser.assignmentId,
              },
            ]
          : []),
      ],
    });
  }
  const where: Prisma.AuditEventWhereInput = {
    ...(input.from || input.to
      ? {
          occurredAt: {
            ...(input.from ? { gte: input.from } : {}),
            ...(input.to ? { lte: input.to } : {}),
          },
        }
      : {}),
    ...(input.eventType ? { eventType: input.eventType } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    ...(filters.length ? { AND: filters } : {}),
  };
  const direction = input.sort === "occurredAt.asc" ? "asc" : "desc";
  const [items, total] = await Promise.all([
    db.auditEvent.findMany({
      where,
      orderBy: [{ occurredAt: direction }, { id: direction }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.auditEvent.count({ where }),
  ]);
  return { items: items.map(serializeAuditEvent), total };
}

export async function getAuditEvent(id: string): Promise<AuditEventRecord | null> {
  const event = await db.auditEvent.findUnique({ where: { id } });
  return event ? serializeAuditEvent(event) : null;
}

export const auditRequestIdentifiers = requestIdentifiers;

/** A row plus the stored object it is about, so a reader sees a name instead of a cuid. */
export interface AuditEventRecord extends AuditEventDto {
  subjectLabel: string | null;
}

/** A cuid or a uuid names nothing a reader can recognise, so it never becomes the label. */
const opaqueSubjectId =
  /^(?:c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const subjectTypeNames: Record<string, string> = {
  resource: "Resource",
  scope_definition: "Scope",
  downstream_resource: "Resource",
  skill: "Skill",
  email_scope_assignment: "Email assignment",
  group_scope_assignment: "Group assignment",
  machine_client: "Machine client",
  machine_key: "Machine key",
  machine_access_token: "Machine token",
  id_jag: "ID-JAG",
  group_provider: "Group provider",
  connector: "Connector",
  connection: "Connection",
  connection_authorization: "Connection",
  iac_workspace: "IaC workspace",
  cli_settings: "CLI",
  "login-provider": "Login provider",
};

/**
 * The stored key, client id or email a row is about, read from the metadata each writer already
 * records. Nothing is added to the schema: a row that names no object falls back to the noun for
 * its subject type, and only a readable subject id is ever printed.
 */
export function auditSubjectLabel(event: {
  subjectType: string | null;
  subjectId: string | null;
  metadata: unknown;
}): string | null {
  if (!event.subjectType) return null;
  const metadata = metadataRecord(event.metadata);
  return (
    subjectReaders[event.subjectType]?.(metadata) ??
    readableSubjectId(event.subjectId) ??
    subjectTypeNames[event.subjectType] ??
    null
  );
}

/** The object filter the export applies; the table mirrors it because a client cannot import this. */
export function auditSubjectMatches(
  event: { subjectLabel: string | null; subjectId: string | null },
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [event.subjectLabel, event.subjectId].some((value) =>
    value?.toLowerCase().includes(needle),
  );
}

/**
 * Every metadata field a subject label is read from, so the filter can match what the row prints.
 * A group assignment's label joins two of them, so a search for one half finds the row and the
 * joined "provider/group" string does not.
 * shortcut: a JSON filter cannot concatenate; fold this into a stored label column if one lands.
 */
export const SUBJECT_LABEL_PATHS: readonly string[][] = [
  ["slug"],
  ["after", "key"],
  ["before", "key"],
  ["normalizedEmail"],
  ["providerKey"],
  ["groupId"],
  ["clientId"],
  ["targetClientId"],
  ["resource"],
  ["audience"],
  ["workspaceName"],
  ["name"],
  ["connectionKey"],
  ["connectorKey"],
  ["accountId"],
];

const subjectReaders: Record<string, (metadata: Record<string, unknown>) => string | null> = {
  skill: (metadata) => text(metadata.slug),
  scope_definition: (metadata) => snapshotKey(metadata.after) ?? snapshotKey(metadata.before),
  downstream_resource: (metadata) => snapshotKey(metadata.after) ?? snapshotKey(metadata.before),
  email_scope_assignment: (metadata) => text(metadata.normalizedEmail),
  group_scope_assignment: (metadata) => {
    const provider = text(metadata.providerKey);
    const group = text(metadata.groupId);
    return provider && group ? `${provider}/${group}` : (provider ?? group);
  },
  machine_client: (metadata) => text(metadata.clientId),
  machine_key: (metadata) => text(metadata.clientId),
  machine_access_token: (metadata) => text(metadata.clientId),
  id_jag: (metadata) =>
    text(metadata.targetClientId) ?? text(metadata.resource) ?? text(metadata.audience),
  group_provider: (metadata) => text(metadata.providerKey),
  connector: connectorSubject,
  connection: connectorSubject,
  connection_authorization: connectorSubject,
  iac_workspace: (metadata) => text(metadata.workspaceName) ?? text(metadata.name),
  cli_settings: () => "CLI",
  "login-provider": () => "Login provider",
};

function connectorSubject(metadata: Record<string, unknown>): string | null {
  return text(metadata.connectionKey) ?? text(metadata.connectorKey) ?? text(metadata.accountId);
}

function metadataRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function snapshotKey(value: unknown): string | null {
  return text(metadataRecord(value).key);
}

function readableSubjectId(subjectId: string | null): string | null {
  return subjectId && !opaqueSubjectId.test(subjectId) ? subjectId : null;
}

export type AuditExportQuery = z.infer<typeof auditExportQuery>;

/** Reads the export link's query so the file holds the rows the table was showing. */
export function parseAuditExportQuery(params: URLSearchParams): AuditExportQuery | null {
  const parsed = auditExportQuery.safeParse(
    Object.fromEntries([...params].filter(([, value]) => value !== "")),
  );
  return parsed.success ? parsed.data : null;
}

/** The downloaded rows: one header line, one line per event, quoted where a field needs it. */
export function auditCsv(events: AuditEventRecord[]): string {
  const header = [
    "occurred_at",
    "event_type",
    "event",
    "actor_type",
    "actor",
    "actor_email",
    "client_id",
    "outcome",
    "reason",
    "object",
    "object_type",
    "request_id",
    "correlation_id",
    "details",
  ];
  const lines = events.map((event) =>
    [
      event.occurredAt,
      event.eventType,
      auditEventCopy(event.eventType).label,
      event.actorType,
      event.actorId,
      event.actorEmail,
      event.clientId,
      event.outcome,
      event.reasonCode,
      event.subjectLabel,
      event.subjectType,
      event.requestId,
      event.correlationId,
      JSON.stringify(event.metadata),
    ]
      .map(csvField)
      .join(","),
  );
  return `${[header.join(","), ...lines].join("\r\n")}\r\n`;
}

function csvField(value: string | null): string {
  if (value === null) return "";
  // A spreadsheet evaluates a cell that starts with these characters, and the metadata holds
  // values a caller supplied, so they are defused rather than trusted.
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

function serializeAuditEvent(event: {
  id: string;
  schemaVersion: number;
  eventType: string;
  occurredAt: Date;
  actorType: string;
  actorId: string;
  actorEmail: string | null;
  clientId: string | null;
  requestId: string;
  correlationId: string | null;
  outcome: string;
  reasonCode: string | null;
  subjectType: string | null;
  subjectId: string | null;
  metadata: Prisma.JsonValue;
}): AuditEventRecord {
  const dto: AuditEventDto = {
    ...event,
    eventType: event.eventType as AuditEventType,
    occurredAt: event.occurredAt.toISOString(),
    actorType: event.actorType as AuditActorType,
    outcome: event.outcome as AuditOutcome,
    reasonCode: event.reasonCode as AuditReasonCode | null,
  };
  return { ...dto, subjectLabel: auditSubjectLabel(dto) };
}
