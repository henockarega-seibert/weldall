import type { Metadata } from "next";
import { ResourcesTable } from "./resources-table";

// The nav item "Resources" opens this page, so the admin chrome already renders that
// name as the heading and the tab. The page sets no heading of its own, so the two
// cannot drift apart.
const title = "Resources";

export const metadata: Metadata = { title };

export default function ResourcesPage() {
  return <ResourcesTable />;
}
