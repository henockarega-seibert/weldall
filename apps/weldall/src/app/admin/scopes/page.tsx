import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import type { Metadata } from "next";
import { listMachineClients } from "@/server/machines/service";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";
import { ScopesTable, type ScopeMachineHolder } from "./scopes-table";

// The nav label for this route is "Scopes", so the heading and the tab carry that name too; the
// page itself lists every scope the deployment defines.
const title = "Scopes";

export const metadata: Metadata = { title };

const scopesColumnLegend: readonly ColumnLegendEntry[] = [
  ["Scope key", "names the scope wherever a grant, a request or a URL refers to it."],
  [
    "Type",
    "says System for a scope Weldall defines and Application for one a downstream resource defines.",
  ],
  ["Description", "is the sentence the scope's owner wrote about what it allows."],
  [
    "Held by",
    "counts the scope assignments, the group assignments and the machine clients that hold the scope, and the number opens the list of holders.",
  ],
  ["Updated", "is when the scope last changed."],
  [
    "Actions",
    "holds the row's edit and delete controls, and reads Not editable on a scope Weldall defines.",
  ],
];

/**
 * The machine clients that hold each scope, keyed by scope key. A machine grant is stored apart
 * from the assignment grants, so the holder count can only include it by adding both reads up.
 */
async function machineHoldersByScope(): Promise<Record<string, ScopeMachineHolder[]> | null> {
  try {
    const machines = await listMachineClients();
    const holders: Record<string, ScopeMachineHolder[]> = {};
    for (const machine of machines) {
      for (const scopeKey of machine.access.scopeKeys) {
        (holders[scopeKey] ??= []).push({ id: machine.id, name: machine.name });
      }
    }
    return holders;
  } catch {
    // A machine read that fails must not take the scope list down with it: the table then counts
    // the assignments alone, and the holder list says the machine side could not be read.
    return null;
  }
}

export default async function ScopesPage() {
  const machineHolders = await machineHoldersByScope();
  return (
    <>
      <HerocrumbsTitle title={title} />
      {/* The definition is the page's first sentence, so a reader moving by heading meets what a
          scope is before any column talk. It carries the holder count on its own: no denominator
          is printed here, so nothing has to be read against a total elsewhere. */}
      <Text as="p" color="secondary">
        A scope is a named permission, such as weldall:administer, that a person or a machine client
        must hold before Weldall allows the action it names. This page lists every scope the
        deployment defines and how many holders each one has; the{" "}
        <Link href="/scopes" className="underline">
          scopes directory
        </Link>{" "}
        lists the ones a person holds.
      </Text>
      {/* The count the table prints holds three kinds, and each kind has its own list, so every kind
          is named here. The total itself is printed once, by the table. */}
      <Text as="p" color="secondary">
        The Held by column counts{" "}
        <Link href="/admin/assignments" className="underline">
          scope assignments
        </Link>
        {", "}
        <Link href="/admin/group-assignments" className="underline">
          group assignments
        </Link>{" "}
        and machine clients. A machine client holds scopes too, so its grant counts as one holder.
        The number itself opens the list of holders.
      </Text>
      <ColumnLegend entries={scopesColumnLegend} />
      <ScopesTable machineHolders={machineHolders} />
    </>
  );
}
