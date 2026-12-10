"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export type CopyState = "idle" | "copied" | "failed";

/** Shown beside the sentence and never copied: the instruction is for the reader, not for the grant. */
export const REQUEST_INSTRUCTION = "Send this to a Weldall administrator.";

/** The one visible name for the control that copies the request sentence. */
export const COPY_REQUEST_LABEL = "Copy request";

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

/** The same request for a surface that grants no scope: what an administrator has to switch on. */
export function requestEnableSentence(ask: string): string {
  return `Please ${ask}.`;
}

/**
 * What the reader sent, remembered in this browser only: a grant lives with the administrator, and
 * nothing here is a permission. The key is the route the request unlocks, so one surface cannot
 * mark another's request as sent.
 */
const REQUESTED_STORAGE_KEY = "weldall:requested-access";
const NO_ROUTES: readonly string[] = [];
const listeners = new Set<() => void>();

/** Routes this browser has asked about. Read fresh on every call; the hook below caches one array. */
export function readRequestedRoutes(): readonly string[] {
  if (typeof window === "undefined") return NO_ROUTES;
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(REQUESTED_STORAGE_KEY) ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((route): route is string => typeof route === "string")
      : NO_ROUTES;
  } catch {
    // Unreadable browser state from an older build: start over instead of failing the page.
    return NO_ROUTES;
  }
}

/** The snapshot `useSyncExternalStore` compares by identity, replaced only when a route is added. */
let snapshot: readonly string[] | null = null;

function getSnapshot(): readonly string[] {
  snapshot ??= readRequestedRoutes();
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Remembers that the request for `route` was copied, so no surface offers it twice. */
export function rememberRequestedRoute(route: string): void {
  // Set before the storage attempt so a refused write still marks the request in this tab.
  snapshot = [...new Set([...readRequestedRoutes(), route])];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(REQUESTED_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Storage refused: the copy still happened, the browser just cannot remember it.
    }
  }
  for (const listener of listeners) listener();
}

/** The routes this browser already asked about; empty while the page is server-rendered. */
export function useRequestedRoutes(): readonly string[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => NO_ROUTES);
}

/** Where a scope is granted, used instead of the request when the reader can grant it themselves. */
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

/**
 * The counterpart of the request for a reader holding `weldall:administer`: the grant happens on the
 * assignment page, so there is nothing to send to anybody and nothing to copy. The surface states
 * why the reader can grant; this is only the way there.
 */
export function GrantScopeLink({ scopes = [] }: { scopes?: readonly string[] }) {
  const keys = scopes.join(", ");

  return (
    <p className="m-0 max-w-prose text-sm leading-relaxed">
      <a className="underline" href={grantScopeHref(scopes)}>
        {keys ? `Grant ${keys} in scope assignments` : "Open scope assignments"}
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

/** The requested state's own words, so the card and the component cannot drift apart. */
export const REQUESTED_LABEL = "Requested";
export const REQUESTED_NOTE =
  "You asked an administrator for this. It stays unavailable until they act.";

export async function copyRequestAccessText(text: string): Promise<CopyState> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    // No fallback path: the failure announcement tells the reader to select the sentence instead.
    return "failed";
  }
}

/**
 * Copies the sentence and, only when the copy worked, remembers the request. A failed copy sent
 * nothing, so it must not mark the card as asked.
 */
export async function sendRequestAccess({
  route,
  sentence,
}: {
  route: string;
  sentence: string;
}): Promise<CopyState> {
  const state = await copyRequestAccessText(sentence);
  if (state === "copied") rememberRequestedRoute(route);
  return state;
}

/**
 * What every surface shows in place of the request once it has been sent. The sentence comes back
 * with it, so the confirmation names what the clipboard holds instead of only that a copy happened.
 */
export function RequestedAccess({ sentence }: { sentence?: string }) {
  return (
    <div className="welcome-copy-action" data-state="requested">
      <span className="text-sm font-medium" role="status">
        {REQUESTED_LABEL}
      </span>
      <p className="m-0 max-w-prose text-sm leading-relaxed">{REQUESTED_NOTE}</p>
      {sentence ? <p className="m-0 max-w-prose text-sm leading-relaxed">{sentence}</p> : null}
    </div>
  );
}

type RequestAccessProps = {
  email: string;
  route: string;
} & (
  | {
      /** The scopes the server says the reader does not hold; never a skill's full requirement. */
      scopes: readonly string[];
    }
  | {
      /** What an administrator has to turn on, where the surface grants no scope. */
      ask: string;
    }
);

export function RequestAccess(props: RequestAccessProps) {
  const { email, route } = props;
  const sentence =
    "ask" in props
      ? requestEnableSentence(props.ask)
      : requestAccessSentence({ email, route, scopes: props.scopes });
  const isRequested = useRequestedRoutes().includes(route);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const copyRequest = async () => {
    setCopyState(await sendRequestAccess({ route, sentence }));
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopyState("idle"), 5000);
  };

  if (isRequested) return <RequestedAccess sentence={sentence} />;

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
