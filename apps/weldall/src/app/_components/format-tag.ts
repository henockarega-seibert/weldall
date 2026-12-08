export function formatTagLabel(tag: string): string {
  return tag.charAt(0).toLocaleUpperCase() + tag.slice(1);
}

/** Lowercase words, so "Contract-Review" and "contract review" are the same tag. */
export function normalizeTag(tag: string): string {
  return tag
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** One tag per normalised value, in first-seen order, keeping the first spelling. */
export function uniqueTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  return tags.filter((tag) => {
    const value = normalizeTag(tag);
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}
