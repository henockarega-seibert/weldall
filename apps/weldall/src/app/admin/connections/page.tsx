import type { Metadata } from "next";
import { ConnectionsTable } from "./connections-table";

export const metadata: Metadata = { title: "Connections" };

export default function Page() {
  return <ConnectionsTable />;
}
