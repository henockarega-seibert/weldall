import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Link } from "@astryxdesign/core/Link";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { db } from "@weldall/db";
import type { Metadata } from "next";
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
    <ListPage title="Group assignments">
      <Card padding={5}>
        <VStack gap={3} hAlign="stretch">
          <Button isDisabled label="Create group assignment" variant="primary" />
          <Text>
            An assignment maps one directory group to scopes, so a group provider has to exist
            first.
          </Text>
          <Text color="secondary">
            The group path is optional. An email assignment grants the same scopes to one person by
            address, so you can grant access without a directory group.
          </Text>
          <Link href="/admin/group-providers" className="underline">
            Add a group provider
          </Link>
          <Link href="/admin/assignments" className="underline">
            Grant scopes by email instead
          </Link>
        </VStack>
      </Card>
    </ListPage>
  );
}
