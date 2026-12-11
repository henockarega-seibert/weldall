import { db } from "@weldall/db";
import type { Metadata } from "next";
import { GROUP_PATH_DEFINITION, GroupAssignmentsEmptyState } from "../empty-state";
import { ListPage } from "../list-page";
import { GroupAssignmentsPage } from "./group-assignments-page";

export const metadata: Metadata = { title: "Group assignments" };

export default async function Page() {
  // An assignment maps a directory group to scopes, so no provider means nothing to assign.
  if ((await db.groupProvider.count()) > 0) {
    return (
      <ListPage
        title="Group assignments"
        description="An assignment maps one directory group to scopes, so every member of the group holds exactly those scopes."
      >
        <GroupAssignmentsPage />
      </ListPage>
    );
  }

  return (
    <ListPage title="Group assignments" description={GROUP_PATH_DEFINITION}>
      <GroupAssignmentsEmptyState count={0} />
    </ListPage>
  );
}
