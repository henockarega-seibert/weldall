"use client";

import type { SortingState, Updater } from "@tanstack/react-table";
import { createParser } from "nuqs";

export function createSortingParser(allowedColumns: ReadonlySet<string>, fallback: SortingState) {
  return createParser<SortingState>({
    parse(value) {
      const [id, direction] = value.split(".");
      if (!id || !allowedColumns.has(id) || (direction !== "asc" && direction !== "desc")) {
        return fallback;
      }
      return [{ id, desc: direction === "desc" }];
    },
    serialize(value) {
      const first = value[0] ?? fallback[0];
      return first ? `${first.id}.${first.desc ? "desc" : "asc"}` : "";
    },
    eq(left, right) {
      return left[0]?.id === right[0]?.id && left[0]?.desc === right[0]?.desc;
    },
  }).withDefault(fallback);
}

export function resolveUpdater<T>(updater: Updater<T>, previous: T): T {
  return typeof updater === "function" ? (updater as (value: T) => T)(previous) : updater;
}

export function sortGlyph(sorted: false | "asc" | "desc") {
  return sorted === "asc" ? "↑" : sorted === "desc" ? "↓" : null;
}

// Size the resize separator moves to for a key, or null when the key is not a resize key.
export function resizeColumnByKey(
  key: string,
  currentSize: number,
  shiftKey: boolean,
  { minSize, maxSize }: { minSize: number; maxSize: number },
) {
  const step = shiftKey ? 24 : 8;
  const nextSize =
    key === "Home"
      ? minSize
      : key === "End"
        ? maxSize
        : key === "ArrowLeft"
          ? currentSize - step
          : key === "ArrowRight"
            ? currentSize + step
            : null;
  return nextSize === null ? null : Math.min(maxSize, Math.max(minSize, nextSize));
}
