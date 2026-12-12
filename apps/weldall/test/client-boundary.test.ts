import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * React server components may render client components, but calling a plain
 * function imported from a "use client" module makes it a client reference and
 * the server render throws React error #441. Vitest does not enforce that
 * boundary, so the check is static: a server module (no "use client") may not
 * import a lowercase name from a client module. Components and types start
 * uppercase and are allowed.
 */
const APP = new URL("../src/app/", import.meta.url);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const isClientModule = (source: string) => /^"use client";/m.test(source.slice(0, 200));

function clientModuleImports(source: string, from: string): string[] {
  const problems: string[] = [];
  const imports = source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"(\.[^"]+)"/gs);
  for (const match of imports) {
    const names = (match[1] ?? "")
      .split(",")
      .map((part) => part.trim().replace(/^type\s+/u, ""))
      .filter(Boolean);
    const target = new URL(`${match[2]}.tsx`, `file://${from}`);
    const targetTs = new URL(`${match[2]}.ts`, `file://${from}`);
    let targetSource = "";
    for (const candidate of [target, targetTs]) {
      try {
        targetSource = readFileSync(candidate, "utf8");
        break;
      } catch {
        // try the next extension
      }
    }
    if (!targetSource || !isClientModule(targetSource)) continue;
    for (const name of names) {
      const bare = name.split(/\s+as\s+/u)[0]?.trim() ?? name;
      if (bare && bare !== "type" && /^[a-z]/u.test(bare)) problems.push(`${from}: ${bare}`);
    }
  }
  return problems;
}

describe("server and client module boundary", () => {
  it("keeps plain functions out of server imports from client modules", () => {
    const files = walk(APP.pathname).filter((file) => /\.(ts|tsx)$/u.test(file));
    const problems = files.flatMap((file) => {
      const source = readFileSync(file, "utf8");
      if (isClientModule(source)) return [];
      return clientModuleImports(source, file);
    });
    expect(problems).toEqual([]);
  });
});
