import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminDomainError } from "@/server/admin/service";
import { getMachineClient } from "@/server/machines/service";
import { MachineDetail } from "../machine-detail";

// The machines table links this page by machine id, so the segment read here is the id the row
// writes. cache() lets generateMetadata and the page share one lookup.
const findMachine = cache(async (machineId: string) => {
  try {
    return await getMachineClient(machineId);
  } catch (error) {
    if (error instanceof AdminDomainError && error.code === "NOT_FOUND") return null;
    throw error;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ machineId: string }>;
}): Promise<Metadata> {
  const { machineId } = await params;
  return { title: (await findMachine(machineId))?.name ?? "Machine not found" };
}

export default async function MachinePage({ params }: { params: Promise<{ machineId: string }> }) {
  const { machineId } = await params;
  const machine = await findMachine(machineId);
  // A machine the inventory does not hold is a 404, not a page that waits for a fetch that fails.
  if (!machine) notFound();
  return <MachineDetail machine={machine} machineId={machine.id} />;
}
