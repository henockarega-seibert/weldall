import { CliError } from "./errors.js";

/**
 * Parse a JSON-valued flag, naming the flag in the usage error. The value is returned
 * unvalidated: the request schema that consumes it validates the shape.
 */
export function parseJsonFlag(flag: string, value: string): any {
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new CliError(`${flag} must contain valid JSON`, { cause: error, exitCode: 2 });
  }
}

/**
 * MCP tool arguments are a JSON object by protocol, so an array or primitive is a
 * usage error rather than a tool call the server has to reject.
 */
export function parseToolArguments(value: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value) as unknown;
  } catch (error) {
    throw new CliError("--arguments must be a JSON object", { cause: error });
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    throw new CliError("--arguments must be a JSON object");
  return parsed as Record<string, unknown>;
}

/**
 * Run one command body with a signal that aborts on SIGINT/SIGTERM, removing both
 * listeners afterwards so a long-lived process does not accumulate them.
 */
export async function withAbortSignal<T>(execute: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  try {
    return await execute(controller.signal);
  } finally {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
  }
}
