import type { Metadata } from "next";
import { listResources, listUsers } from "@/server/admin/service";
import { listAuditEvents } from "@/server/audit/service";
import { listConnections } from "@/server/connectors/core/connections";
import { listMachineClients } from "@/server/machines/service";
import { AdminOverview } from "./admin-overview";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminIndex() {
  const [users, resources, machineClients, connections, audit] = await Promise.all([
    listUsers({ page: 1, pageSize: 1 }),
    listResources({ page: 1, pageSize: 1 }),
    listMachineClients(),
    listConnections(),
    listAuditEvents({ page: 1, pageSize: 5, sort: "occurredAt.desc" }),
  ]);

  return (
    <AdminOverview
      counts={{
        users: users.total,
        resources: resources.total,
        machineClients: machineClients.length,
        connections: connections.length,
      }}
      recentEvents={audit.items}
    />
  );
}
