"use client";

import { useEffect, useRef, useState } from "react";

export type CopyState = "idle" | "copied" | "failed";

/** Shown beside the sentence and never copied: the instruction is for the reader, not for the grant. */
export const REQUEST_INSTRUCTION = "Send this to a Weldall administrator.";

/**
 * The sentence a reader sends to an administrator. Built only from the signed-in address, the
 * missing scope keys and the route those scopes unlock, so it can name no third party.
 */
export function requestAccessSentence({
  email,
  route,
  scopes,
}: {
  email: string;
  route: string;
  scopes: readonly string[];
}): string {
  const noun = scopes.length === 1 ? "scope" : "scopes";
  return `Please grant the ${scopes.join(", ")} ${noun} to ${email} so I can open ${route}.`;
}

/** Where a scope is granted, used instead of the request when the reader can grant it themselves. */
export const ASSIGNMENTS_ROUTE = "/admin/assignments";

/**
 * The counterpart of the request for a reader holding `weldall:administer`: the grant happens on the
 * assignment page, so there is nothing to send to anybody.
 */
export function GrantScopeLink({ scopes }: { scopes: readonly string[] }) {
  const keys = scopes.join(", ");

  return (
    <p className="m-0 max-w-prose text-sm leading-relaxed">
      {`You hold the administrator scope, so you can grant the ${keys} scope yourself.`}{" "}
      <a className="underline" href={ASSIGNMENTS_ROUTE}>
        {`Grant ${keys} in scope assignments`}
      </a>
    </p>
  );
}

/** What the live region says after a copy attempt. */
export const COPY_ANNOUNCEMENT: Record<CopyState, string> = {
  idle: "",
  copied: "Request copied",
  failed: "Could not copy the request",
};

export async function copyRequestAccessText(text: string): Promise<CopyState> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    // No fallback path: the failure announcement tells the reader to select the sentence instead.
    return "failed";
  }
}

export function RequestAccess({
  email,
  route,
  scopes,
}: {
  email: string;
  route: string;
  scopes: readonly string[];
}) {
  const sentence = requestAccessSentence({ email, route, scopes });
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const copyRequest = async () => {
    setCopyState(await copyRequestAccessText(sentence));
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopyState("idle"), 5000);
  };

  return (
    <div className="welcome-copy-action" data-state={copyState}>
      {/* Prose, not a code block: the sentence is a message. The copy button copies the sentence only. */}
      <p className="m-0 max-w-prose text-sm leading-relaxed">
        {sentence} {REQUEST_INSTRUCTION}
      </p>
      <button className="welcome-copy-button" onClick={() => void copyRequest()} type="button">
        Copy request
      </button>
      <span aria-live="polite" className="text-sm" role="status">
        {COPY_ANNOUNCEMENT[copyState]}
      </span>
    </div>
  );
}
