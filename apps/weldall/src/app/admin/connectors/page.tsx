import type { Metadata } from "next";
import { ManagedConfiguration } from "./configuration-page";

export const metadata: Metadata = { title: "Connectors" };

export default function Page() {
  return <ManagedConfiguration />;
}
