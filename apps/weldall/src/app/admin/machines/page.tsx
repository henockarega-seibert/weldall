import type { Metadata } from "next";
import { MachinesTable } from "./machines-table";

export const metadata: Metadata = { title: "Machine clients" };

export default function MachinesPage() {
  return <MachinesTable />;
}
