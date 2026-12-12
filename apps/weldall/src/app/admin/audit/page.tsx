import { Text } from "@astryxdesign/core/Text";
import { AUDIT_EVENT_TYPES } from "@/lib/audit";
import {
  AUDIT_RECORDED_GROUPS,
  AUDIT_RETENTION_NOTE,
  AUDIT_UNRECORDED_GROUPS,
} from "@/lib/audit-event-labels";
import type { Metadata } from "next";
import { AuditEventsTable } from "./audit-events-table";

// The nav item that opens this page reads "Audit logs", and the admin chrome renders that same
// name as the heading and the tab. The page names the log once, here, and never a second way.
const title = "Audit logs";

export const metadata: Metadata = { title };

/**
 * The coverage list is shared with the server and still spells this page "CLI settings", while the
 * navigation calls it CLI. The list stays one source; this page renders the page's own name.
 * shortcut: the shared list owns the word, fold this away when it is edited.
 */
function auditGroupName(group: string): string {
  return group.replace("CLI settings", "CLI");
}

/**
 * Where each gap is answered instead. The shared list states what the log cannot show; a reader who
 * learns that needs the next step, so each item ends with one sentence naming the surface that does
 * hold the answer.
 * shortcut: keyed by each item's leading words; fold the sentence into the shared list when it moves.
 */
const UNRECORDED_NEXT_STEP: Record<string, string> = {
  "Sign-in failures":
    "Your login provider's own sign-in log records every refused sign-in and why it was refused.",
  "User lifecycle":
    "The directory at your login provider records accounts being created and removed, and /admin/users shows who currently exists.",
  "Consent grants":
    "The connections page lists each account a person connected and the scopes they approved.",
  "Skill retrievals":
    "The skill's page counts those retrievals, and no login provider or connections page shows which person retrieved a skill.",
  "Machine lifecycle":
    "The machine page lists the clients, keys and grants that exist, and no login provider or connections page records a machine client's lifecycle.",
  "Connection credential rejection":
    "The connections page marks a connection whose credential needs renewing as needing a reconnect.",
};

/** The gap the shared list states, followed by the surface that answers it. */
function auditUnrecordedItem(group: string): string {
  const nextStep = UNRECORDED_NEXT_STEP[group.split(":")[0]?.trim() ?? ""];
  return nextStep ? `${group} ${nextStep}` : group;
}

export default function AuditPage() {
  return (
    <>
      <section className="grid grid-cols-1 gap-2" aria-labelledby="audit-coverage-title">
        <div className="grid gap-1">
          <h2 className="m-0 text-xl font-semibold" id="audit-coverage-title">
            What the audit log records
          </h2>
          <Text color="secondary">
            {AUDIT_EVENT_TYPES.length} event types are recorded. Each row names the event in plain
            language and keeps the raw code underneath it, so a row can be matched against the{" "}
            <a className="underline" href="#audit-event-types">
              event type list
            </a>{" "}
            below.
          </Text>
        </div>
        <ul className="m-0 grid gap-1 pl-5" id="audit-event-types">
          {AUDIT_RECORDED_GROUPS.map((group) => (
            <li key={group}>
              <Text color="secondary">{auditGroupName(group)}</Text>
            </li>
          ))}
        </ul>
        <Text color="secondary">Not recorded here:</Text>
        <ul className="m-0 grid gap-1 pl-5">
          {AUDIT_UNRECORDED_GROUPS.map((group) => (
            <li key={group}>
              <Text color="secondary">{auditUnrecordedItem(group)}</Text>
            </li>
          ))}
        </ul>
        <Text color="secondary" type="supporting">
          {AUDIT_RETENTION_NOTE}
        </Text>
      </section>
      <AuditEventsTable />
    </>
  );
}
