import type { Metadata } from "next";
import { ScopesTable } from "./scopes-table";

export const metadata: Metadata = { title: "Scopes" };

export default function ScopesPage() {
  return <ScopesTable />;
}
