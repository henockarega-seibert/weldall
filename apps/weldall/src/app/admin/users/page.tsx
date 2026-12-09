import type { Metadata } from "next";
import { ListPage } from "../list-page";
import { UsersTable } from "./users-table";

export const metadata: Metadata = { title: "Users" };

export default function UsersPage() {
  return (
    <ListPage
      title="Users"
      description="A scope assignment can be created before the person's first sign-in, so their access is ready when their account appears."
    >
      <UsersTable />
    </ListPage>
  );
}
