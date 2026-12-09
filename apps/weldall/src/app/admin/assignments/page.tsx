import { Link } from "@astryxdesign/core/Link";
import type { Metadata } from "next";
import { ListPage } from "../list-page";
import { AssignmentsTable } from "./assignments-table";

export const metadata: Metadata = { title: "Scope assignments" };

export default function AssignmentsPage() {
  return (
    <ListPage
      title="Scope assignments"
      description={
        <>
          An assignment grants scopes to one email address, so a person holds exactly the access
          those scopes give.{" "}
          <Link href="/admin/scopes" className="underline">
            Admin scopes
          </Link>{" "}
          lists what each key means, and{" "}
          <Link href="/admin/group-assignments" className="underline">
            Group assignments
          </Link>{" "}
          grants the same scopes to a directory group.
        </>
      }
    >
      <AssignmentsTable />
    </ListPage>
  );
}
