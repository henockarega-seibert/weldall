import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ConnectionsTable } from "./connections-table";

// "Connections" sits next to "Connectors" in the admin nav; the qualifier keeps
// the tab readable on its own.
const title = "Admin connections";

export const metadata: Metadata = { title };

export default function Page() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <ConnectionsTable />
    </>
  );
}
