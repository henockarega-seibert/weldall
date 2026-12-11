import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ColumnLegend, type ColumnLegendEntry } from "../connections/connections-table";
import { ScopesTable } from "./scopes-table";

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
    "Assignments",
    "counts the email assignments and group assignments that grant the scope, and the number opens them.",
  ],
  ["Updated", "is when the scope last changed."],
  [
    "Actions",
    "holds the row's edit and delete controls, and reads Not editable on a scope Weldall defines.",
  ],
];

export default function ScopesPage() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      {/* The definition is the page's first sentence, so a reader moving by heading meets what a
          scope is before any column talk. It carries the holder count on its own: no denominator
          is printed here, so nothing has to be read against a total elsewhere. */}
      <Text as="p" color="secondary">
        A scope is a named permission, such as weldall:administer, that a person or a machine client
        must hold before Weldall allows the action it names. This page lists every scope the
        deployment defines and how many assignments hold each one; the{" "}
        <Link href="/scopes" className="underline">
          scopes directory
        </Link>{" "}
        lists the ones a person holds.
      </Text>
      {/* The count the table prints holds two kinds, and each kind has its own list, so both kinds
          are named and linked here. The total itself is printed once, by the table. */}
      <Text as="p" color="secondary">
        The Assignments column counts{" "}
        <Link href="/admin/assignments" className="underline">
          email assignments
        </Link>{" "}
        and{" "}
        <Link href="/admin/group-assignments" className="underline">
          group assignments
        </Link>
        . Machine clients hold scopes too, and their grants are not counted. The number itself opens
        the email assignments that hold the scope.
      </Text>
      <ColumnLegend entries={scopesColumnLegend} />
      <ScopesTable />
    </>
  );
}
