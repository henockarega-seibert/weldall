/**
 * Table result-count wording, kept in a plain module so server components can
 * call it: importing a plain function from a "use client" module makes it a
 * client reference and the server render throws React error #441.
 */
export function tableResultCountText(
  total: number,
  hasFilters: boolean,
  noun: { one: string; many: string },
) {
  const label = `${total} ${total === 1 ? noun.one : noun.many}`;
  if (!hasFilters) return `${label} in total.`;
  return `${label} ${total === 1 ? "matches" : "match"} these filters.`;
}
