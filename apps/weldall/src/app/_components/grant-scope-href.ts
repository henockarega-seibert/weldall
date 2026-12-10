/** Where a scope is granted, used instead of the request when the reader can grant it. */
export const ASSIGNMENTS_ROUTE = "/admin/assignments";

/**
 * The assignment list filtered to the scope it names, so a reader lands on the holders of that key
 * instead of the whole list. No key to name means the whole list.
 */
export function grantScopeHref(scopes: readonly string[]): string {
  const [firstScope] = scopes;
  // shortcut: the `?scope=` shape is repeated from the assignments list's own builder, which sits in
  // a table module a copy block must not pull in; move the builder to a leaf module when it grows.
  return firstScope ? `${ASSIGNMENTS_ROUTE}?scope=${firstScope}` : ASSIGNMENTS_ROUTE;
}
