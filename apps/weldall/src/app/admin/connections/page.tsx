import type { Metadata } from "next";
import { ConnectionsTable } from "./connections-table";

// The nav entry that opens this page reads "Connections", so the heading and the
// tab use the same word instead of a second name for the one object.
const title = "Connections";

export const metadata: Metadata = { title };

export default function Page() {
  return <ConnectionsTable />;
}
