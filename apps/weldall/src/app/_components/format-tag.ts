/** Tags that are acronyms, so their canonical label keeps the upper case. */
const TAG_ACRONYMS = new Set(["nda", "rfp", "seo"]);

/**
 * One label per tag slug, whatever spelling reached it: "Contract-Review" and "contract review"
 * both read "Contract Review".
 */
export function formatTagLabel(tag: string): string {
  return normalizeTag(tag)
    .split(" ")
    .map((word) =>
      TAG_ACRONYMS.has(word)
        ? word.toLocaleUpperCase()
        : word.charAt(0).toLocaleUpperCase() + word.slice(1),
    )
    .join(" ");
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
