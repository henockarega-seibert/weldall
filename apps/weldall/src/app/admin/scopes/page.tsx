import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ScopesTable } from "./scopes-table";

// The nav label for this route is "Scopes", so the heading and the tab carry that name too; the
// page itself lists every scope the deployment defines.
const title = "Scopes";

export const metadata: Metadata = { title };

export default function ScopesPage() {
  return (
    <>
      <HerocrumbsTitle title={title} />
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
      <ScopesTable />
    </>
  );
}
