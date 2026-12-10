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
      <Text as="p" color="secondary">
        The Assignments column counts email assignments and group assignments. Machine clients hold
        scopes too, and their grants are not counted.
      </Text>
      <ScopesTable />
    </>
  );
}
