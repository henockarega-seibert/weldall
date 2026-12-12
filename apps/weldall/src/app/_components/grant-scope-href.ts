/** Where a scope is granted, used instead of the request when the reader can grant it. */
export const ASSIGNMENTS_ROUTE = "/admin/assignments";

/** The new-assignment form, which is the surface that completes a grant. */
export const NEW_ASSIGNMENT_ROUTE = `${ASSIGNMENTS_ROUTE}/new`;

/**
 * The assignment form opened with every missing scope ticked, one `?scope=` entry per key, because
 * the form reads them all. A link that named only the first scope left the skill or resource locked
 * after the grant. No key to name means the assignment list, the page that lists what is granted.
 */
export function grantScopeHref(scopes: readonly string[]): string {
  if (scopes.length === 0) return ASSIGNMENTS_ROUTE;
  // Scope keys match the server's `namespace:permission` charset, so a key needs no escaping.
  return `${NEW_ASSIGNMENT_ROUTE}?${scopes.map((scope) => `scope=${scope}`).join("&")}`;
}
