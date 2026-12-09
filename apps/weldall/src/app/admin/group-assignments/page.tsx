import type { Metadata } from "next";
import { GroupAssignmentsPage } from "./group-assignments-page";

export const metadata: Metadata = { title: "Group assignments" };

export default function Page() {
  return <GroupAssignmentsPage />;
}
