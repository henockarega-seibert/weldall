"use server";

import { headers } from "next/headers";
import { db } from "@weldall/db";
import { ConnectorError } from "@/server/connectors/contracts";
import { findOwnedConnection, startConnection } from "@/server/connectors/core/connections";
import { authenticateConnectorBrowserActor } from "@/server/connectors/http";
import { WELDALL_ISSUER } from "@/server/oauth/constants";

/**
 * Reconnects one of the signed-in person's connections through the same browser actor and the same
 * startConnection path the connectors page's inline action reaches. The admin table is a client
 * component and cannot import that inline action, so this module is the browser-session entry point
 * the row action calls.
 */
export async function reconnectConnection(
  connectionId: string,
): Promise<{ setupUrl: string } | { error: string }> {
  try {
    const forwarded = new Headers();
    (await headers()).forEach((value, key) => forwarded.set(key, value));
    forwarded.set("content-type", "application/json");
    forwarded.set("x-weldall-csrf", "1");
    const request = new Request(`${WELDALL_ISSUER}/connectors`, {
      method: "POST",
      headers: forwarded,
    });
    const actor = await authenticateConnectorBrowserActor({ request });
    const prior = await findOwnedConnection({ tx: db, selector: connectionId, actor });
    const { setupUrl } = await startConnection({
      actor,
      input: { connector: prior.connector.key, name: prior.name, reconnect: prior.id },
    });
    return { setupUrl };
  } catch (error) {
    return {
      error:
        error instanceof ConnectorError
          ? error.message
          : "The connection could not be reconnected. Reload the page and try again.",
    };
  }
}
