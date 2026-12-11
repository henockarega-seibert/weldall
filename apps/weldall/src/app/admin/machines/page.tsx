import type { Metadata } from "next";
import { listAuditEvents } from "@/server/audit/service";
import { MachinesTable } from "./machines-table";

export const metadata: Metadata = { title: "Machine clients" };

const AUDIT_WINDOW = 200;

export default async function MachinesPage() {
  const audit = await listAuditEvents({
    page: 1,
    pageSize: AUDIT_WINDOW,
    eventType: "machine_token.issued",
    sort: "occurredAt.desc",
  });
  return (
    <MachinesTable
      auditClientIds={audit.items.flatMap((event) => (event.clientId ? [event.clientId] : []))}
    />
  );
}
