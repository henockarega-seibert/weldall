import type { Metadata } from "next";
import { AssignmentsTable } from "./assignments-table";

export const metadata: Metadata = { title: "Scope assignments" };

export default function AssignmentsPage() {
  return <AssignmentsTable />;
}
