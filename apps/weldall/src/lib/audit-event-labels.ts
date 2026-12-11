import type { AuditEventDto, AuditEventType } from "./audit";

export interface AuditEventCopy {
  label: string;
  description: string;
}

/**
 * Reader-facing copy for every recorded event type. The raw code stays the identifier: the
 * table shows it under the label so an operator can still match it against the server source.
 */
export const AUDIT_EVENT_COPY: Record<AuditEventType, AuditEventCopy> = {
  "login.installation.completed": {
    label: "First administrator installed",
    description:
      "The first administrator finished setup and received the administrator and login scopes.",
  },
  "login.provider.saved": {
    label: "Login provider saved",
    description:
      "An administrator created or changed a login provider, including whether it is enabled.",
  },
  "connector.configuration": {
    label: "Connector configuration changed",
    description: "A connector was registered, edited or removed.",
  },
  "connector.lifecycle": {
    label: "Connector connected or disconnected",
    description: "A user connected, reauthorized or disconnected a connector account.",
  },
  "connector.request": {
    label: "Connector request",
    description: "A connector called a provider on a user's behalf and recorded the result.",
  },
  "id_jag.issued": {
    label: "ID-JAG issued",
    description: "Weldall signed an ID-JAG so a desktop client could get downstream access.",
  },
  "id_jag.denied": {
    label: "ID-JAG denied",
    description: "Weldall refused an ID-JAG request before signing anything.",
  },
  "id_jag.failed": {
    label: "ID-JAG failed",
    description: "Weldall could not sign a requested ID-JAG because of an internal error.",
  },
  "machine_client.created": {
    label: "Machine client created",
    description: "An administrator registered a machine client.",
  },
  "machine_client.updated": {
    label: "Machine client changed",
    description: "A machine client's name or enabled state changed.",
  },
  "machine_client.deactivated": {
    label: "Machine client deactivated",
    description: "A machine client was disabled and can no longer authenticate.",
  },
  "machine_client.deleted": {
    label: "Machine client deleted",
    description: "A machine client and its access were deleted.",
  },
  "machine_key.registered": {
    label: "Machine key registered",
    description: "A public key was registered for a machine client.",
  },
  "machine_key.revoked": {
    label: "Machine key revoked",
    description: "A machine client's key can no longer sign requests.",
  },
  "machine_access.replaced": {
    label: "Machine access replaced",
    description: "The resources and scopes a machine client may request changed.",
  },
  "machine_token.issued": {
    label: "Machine token issued",
    description: "Weldall issued an access token to a machine client.",
  },
  "machine_token.denied": {
    label: "Machine token denied",
    description: "A machine token request was refused.",
  },
  "machine_token.failed": {
    label: "Machine token failed",
    description: "Weldall could not issue a machine token because of an internal error.",
  },
  "user_scopes.created": {
    label: "Email assignment created",
    description: "Scopes were granted to an email address.",
  },
  "user_scopes.replaced": {
    label: "Email assignment changed",
    description: "The scopes granted to an email address changed.",
  },
  "user_scopes.deleted": {
    label: "Email assignment removed",
    description: "An email address lost its last scope and the assignment was removed.",
  },
  "resource_scopes.created": {
    label: "Resource or scope added",
    description: "A downstream resource or a scope definition was created.",
  },
  "resource_scopes.replaced": {
    label: "Resource or scope changed",
    description: "A downstream resource or a scope definition was edited.",
  },
  "resource_scopes.deleted": {
    label: "Resource or scope removed",
    description: "A downstream resource or a scope definition was deleted.",
  },
  "cli_settings.updated": {
    label: "CLI updated",
    description: "The appendix or logo served to desktop clients changed.",
  },
  "client_policy.updated": {
    label: "Client policy updated",
    description: "A client policy changed for one group or for everyone.",
  },
  "skill.created": {
    label: "Skill added",
    description: "A skill was added to the registry.",
  },
  "skill.updated": {
    label: "Skill changed",
    description: "A skill's content, scopes or metadata changed.",
  },
  "skill.deleted": {
    label: "Skill removed",
    description: "A skill was deleted from the registry.",
  },
  "group_provider.created": {
    label: "Group provider added",
    description: "A group provider was registered.",
  },
  "group_provider.updated": {
    label: "Group provider changed",
    description: "A group provider's settings or credentials changed.",
  },
  "group_provider.deleted": {
    label: "Group provider removed",
    description: "A group provider was deleted.",
  },
  "group_provider.tested": {
    label: "Group provider tested",
    description: "A group provider connection test ran and reported its result.",
  },
  "group_scopes.created": {
    label: "Group assignment created",
    description: "Scopes were granted to a directory group.",
  },
  "group_scopes.replaced": {
    label: "Group assignment changed",
    description: "The scopes granted to a directory group changed.",
  },
  "group_scopes.deleted": {
    label: "Group assignment removed",
    description: "A directory group lost its last scope and the assignment was removed.",
  },
  "iac.plan.generated": {
    label: "IaC plan generated",
    description: "A manifest produced a plan of the changes it would apply.",
  },
  "iac.apply.succeeded": {
    label: "IaC apply succeeded",
    description: "A manifest was applied and its changes were written.",
  },
  "iac.apply.denied": {
    label: "IaC apply denied",
    description: "Weldall refused a manifest apply because the actor lacked permission.",
  },
  "iac.apply.failed": {
    label: "IaC apply failed",
    description: "A manifest apply stopped on an error.",
  },
  "iac.object.imported": {
    label: "IaC object imported",
    description: "An existing object was adopted into the IaC workspace.",
  },
  "iac.object.unmanaged": {
    label: "IaC object unmanaged",
    description: "An object was removed from IaC management without being deleted.",
  },
  "iac.state.moved": {
    label: "IaC state moved",
    description: "An object's IaC state was moved to a different workspace path.",
  },
  "audit.exported": {
    label: "Audit log exported",
    description:
      "An administrator saved the audit rows matching a filter as a CSV file, and the export recorded itself.",
  },
};

export function auditEventCopy(eventType: string): AuditEventCopy {
  return (
    AUDIT_EVENT_COPY[eventType as AuditEventType] ?? {
      label: eventType,
      description: "This Weldall version has no description for this event type.",
    }
  );
}

const timestampFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
});

export function formatAuditTimestamp(occurredAt: string): string {
  const date = new Date(occurredAt);
  return Number.isNaN(date.getTime()) ? occurredAt : timestampFormatter.format(date);
}

/** The row's accessible name: what happened, to whom, when and with which outcome. */
export function auditEventRowName(
  event: Pick<AuditEventDto, "eventType" | "occurredAt" | "actorId" | "actorEmail" | "outcome">,
): string {
  return [
    `${auditEventCopy(event.eventType).label} (${event.eventType})`,
    event.actorEmail ?? event.actorId,
    formatAuditTimestamp(event.occurredAt),
    event.outcome,
  ].join(", ");
}

export function auditResultCountText(total: number, hasFilters: boolean): string {
  const noun = total === 1 ? "audit event" : "audit events";
  if (!hasFilters) return `${total} ${noun} in total.`;
  return `${total} ${noun} ${total === 1 ? "matches" : "match"} these filters.`;
}

/** The groups the log covers, as rendered on the audit page. */
export const AUDIT_RECORDED_GROUPS: readonly string[] = [
  "Login provider setup and changes",
  "ID-JAG issuance for desktop clients",
  "Machine clients, their keys, access and tokens",
  "Email and group scope assignments",
  "Downstream resources and scope definitions",
  "Skills, connectors, client policy and CLI",
  "Infrastructure-as-code plans and applies",
];

/**
 * What the log does not cover. Each entry names a surface that exists elsewhere in Weldall and
 * writes no audit event, or writes one under a label that does not name it, so a reviewer does not
 * read absence of rows as absence of activity.
 */
export const AUDIT_UNRECORDED_GROUPS: readonly string[] = [
  "Sign-in failures: a refused sign-in writes no audit event.",
  "User lifecycle: creating or deleting a user writes no audit event.",
  "Consent grants: a user approving a client's scopes writes no audit event.",
  "Skill retrievals: a retrieval is counted in the skill retrieval record and writes no audit event.",
  // The two clients seed.dev-users.ts writes token rows for without a MachineClient row, so the
  // create, key-register and access-replace paths never run for them. machine-audit.ts says the
  // same, and the machines page prints it beside the inventory.
  "Machine lifecycle: the development seed writes machine token rows for dev-invoice-sync and dev-report-builder without a machine client row, so no creation, key-registration or access-grant event exists for them.",
  "Connection credential rejection: a refused or expired credential has no event of its own, so the row reads only as a failed connector request or connection refresh.",
];

/** No delete path exists for audit events, so no retention period is claimed. */
export const AUDIT_RETENTION_NOTE =
  "Nothing in Weldall deletes audit events, so every recorded event stays.";
