import type { Metadata } from "next";
import { ResourcesTable } from "./resources-table";

export const metadata: Metadata = { title: "Resources" };

export default function ResourcesPage() {
  return <ResourcesTable />;
}
