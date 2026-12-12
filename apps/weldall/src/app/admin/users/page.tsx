import { Link } from "@astryxdesign/core/Link";
import type { Metadata } from "next";
import { ListPage } from "../list-page";
import { UsersTable } from "./users-table";

export const metadata: Metadata = { title: "Users" };

export default function UsersPage() {
  return (
    <ListPage
      title="Users"
      description={
        <>
          A scope assignment can be created before the person&apos;s first sign-in, so their access
          is ready when their account appears. Group assignments grant scopes as well, but they need
          a directory group first: connect one on the{" "}
          <Link href="/admin/group-providers" className="underline">
            group providers page
          </Link>
          . Until then every grant names one person.
        </>
      }
    >
      <UsersTable />
    </ListPage>
  );
}
