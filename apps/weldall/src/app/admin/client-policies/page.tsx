import type { Metadata } from "next";
import { ClientPoliciesPage } from "./client-policies-page";

export const metadata: Metadata = { title: "Client policies" };

export default function Page() {
  return <ClientPoliciesPage />;
}
