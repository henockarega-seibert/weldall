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
          The table below lists email assignments. An assignment grants scopes to one email address,
          so a person holds exactly the access those scopes give. An assignment can be created
          before the person's first sign-in, so the scopes are already in place when they arrive.{" "}
          <Link href="/admin/scopes" className="underline">
            Scopes
          </Link>{" "}
          lists what each key means, and{" "}
          <Link href="/admin/group-assignments" className="underline">
            Group assignments
          </Link>{" "}
          grants the same scopes to a directory group. A group assignment needs a group provider
          first: connect one on the{" "}
          <Link href="/admin/group-providers" className="underline">
            group providers page
          </Link>
          . Until then this page lists email assignments only.
        </>
      }
    >
      <AssignmentsTable />
    </ListPage>
  );
}
