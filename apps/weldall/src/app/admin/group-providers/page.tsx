import type { Metadata } from "next";
import { GroupProvidersPage } from "./providers-page";

export const metadata: Metadata = { title: "Group providers" };

export default function Page() {
  return <GroupProvidersPage />;
}
