/**
 * Inventory-versus-audit reconciliation for machine clients, kept in a plain
 * module so server code and tests can import it without loading the client
 * table (which turns into a client reference on the server and drags the
 * whole table stack into every test import).
 */

/**
 * Client IDs the development seed writes machine token events for
 * (packages/db/prisma/seed.dev-users.ts, MACHINE_USAGE). Only the first also has an inventory row.
 */
export const developmentSeedMachineClientIds = [
  "dev-expenses-reader",
  "dev-invoice-sync",
  "dev-report-builder",
] as const;

/** Audit-log clients the inventory does not hold, split into development seed and unknown. */
export function reconcileMachineAudit(
  inventoryClientIds: Iterable<string>,
  auditClientIds: Iterable<string>,
): { seed: string[]; unknown: string[] } {
  const inventory = new Set(inventoryClientIds);
  const seeded = new Set<string>(developmentSeedMachineClientIds);
  const seed = new Set<string>();
  const unknown = new Set<string>();
  for (const clientId of auditClientIds) {
    if (inventory.has(clientId)) continue;
    (seeded.has(clientId) ? seed : unknown).add(clientId);
  }
  return { seed: [...seed].sort(), unknown: [...unknown].sort() };
}
