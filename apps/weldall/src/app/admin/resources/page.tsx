import { Text } from "@astryxdesign/core/Text";
import type { Metadata } from "next";
import { holdingsNote } from "../../resources/page";
import { ResourcesTable } from "./resources-table";

// The nav item "Resources" opens this page, so the admin chrome already renders that
// name as the heading and the tab. The page sets no heading of its own, so the two
// cannot drift apart.
const title = "Resources";

export const metadata: Metadata = { title };

export default function ResourcesPage() {
  return (
    <>
      {/* The public list's rule, in this list's words: the markers below count the reader's own
          scopes, and the Scopes page holds the complete set. Kept out of the table so the two
          pages cannot label the same count differently. */}
      <Text as="p" color="secondary">
        {holdingsNote(
          "Held means you hold the scope and Not held means you do not, so each resource's lines are your share of it.",
        )}
      </Text>
      <ResourcesTable />
    </>
  );
}
