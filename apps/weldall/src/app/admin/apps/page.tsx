"use client";

import { Text } from "@astryxdesign/core/Text";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/react";
import { AppsTable } from "./apps-table";

/**
 * The apps Weldall discovered from resources. Until a resource publishes one there is nothing to
 * tabulate, so the page walks the reader to the switch that turns discovery on: the resource's own
 * page, opened from its row in the resources list. The list itself renders no switch.
 */
export default function AppsPage() {
  const trpc = useTRPC();
  // The table's own first page: the same key, so the two share one cache entry and one request.
  const apps = useQuery(trpc.admin.apps.list.queryOptions({ page: 1, pageSize: 200, q: "" }));

  if (apps.data?.items.length === 0) {
    return (
      <Text color="secondary">
        Apps stay off until a resource publishes them. Open the resource from its row in{" "}
        <a className="underline" href="/admin/resources">
          Resources
        </a>{" "}
        and turn on “Discover apps from this resource” on the resource page; every app published
        that way is listed here.
      </Text>
    );
  }
  return <AppsTable />;
}
