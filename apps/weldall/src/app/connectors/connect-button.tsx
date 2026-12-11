"use client";

import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";

/** What the page's start action answers: the setup page to open, or the sentence to show instead. */
export type ConnectResult = { setupUrl: string } | { error: string };

/**
 * The one control that starts a connection. It opens the setup page the CLI opens, so the scope
 * choice and the provider consent screen stay the flow that already exists.
 */
export function ConnectButton({
  connectorKey,
  start,
}: {
  connectorKey: string;
  start: (connectorKey: string) => Promise<ConnectResult>;
}) {
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setIsStarting(true);
    setError(null);
    try {
      const result = await start(connectorKey);
      if ("error" in result) {
        setError(result.error);
        setIsStarting(false);
        return;
      }
      window.location.assign(result.setupUrl);
    } catch {
      // A failed call sent nothing, so the reader can try again instead of seeing a stale error.
      setError("The connection could not start. Reload the page and try again.");
      setIsStarting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        label="Connect your account"
        size="sm"
        variant="secondary"
        isLoading={isStarting}
        isDisabled={isStarting}
        onClick={() => void connect()}
      />
      <span aria-live="polite" className="text-sm" role="status">
        {error}
      </span>
    </>
  );
}
