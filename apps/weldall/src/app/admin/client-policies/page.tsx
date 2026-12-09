import type { Metadata } from "next";
import { ListPage } from "../list-page";
import { ClientPoliciesPage } from "./client-policies-page";

export const metadata: Metadata = { title: "Client policies" };

export default function Page() {
  return (
    <ListPage title="Client policies">
      <ClientPoliciesPage />
    </ListPage>
  );
}
