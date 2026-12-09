import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ResourcesTable } from "./resources-table";

// The public /resources page already owns "Resources", so the admin tab says
// which of the two it is.
const title = "Admin resources";

export const metadata: Metadata = { title };

export default function ResourcesPage() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <ResourcesTable />
    </>
  );
}
