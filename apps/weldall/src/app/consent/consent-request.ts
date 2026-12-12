import type { ScopeDescriptor } from "@/server/connectors/display";

/** Allowlisted client display names; an unknown client_id is never echoed to the page. */
const clientNames: Record<string, string> = {
  "weldall-cli": "Weldall CLI",
};

/** Allowlisted scope copy for the CLI grant, in the shape connectors already use for consent. */
const cliScopes: ScopeDescriptor[] = [
  {
    id: "openid",
    label: "Sign you in",
    description: "Confirms your Weldall identity for this sign-in.",
    group: "Account",
    required: true,
  },
  {
    id: "profile",
    label: "Your profile",
    description: "Reads your name and profile picture.",
    group: "Account",
    required: false,
  },
  {
    id: "email",
    label: "Your email address",
    description: "Reads the email address your login provider verified.",
    group: "Account",
    required: false,
  },
  {
    id: "offline_access",
    label: "Stay signed in",
    description: "Lets the client refresh its session without asking you to sign in again.",
    group: "Session",
    required: false,
  },
  {
    id: "weldall:scopes",
    label: "Your Weldall skills and grants",
    description: "Reads the skills, apps and agents your account is allowed to use.",
    group: "Weldall",
    required: false,
  },
];

export interface ConsentRequest {
  clientName: string | null;
  scopes: ScopeDescriptor[];
}

/** Turns the untrusted consent query into allowlisted, renderable text only. */
export function describeConsentRequest(
  query: Record<string, string | string[] | undefined>,
): ConsentRequest {
  const clientId = typeof query.client_id === "string" ? query.client_id : "";
  const scopeText =
    typeof query.scope === "string"
      ? query.scope
      : Array.isArray(query.scope)
        ? query.scope.join(" ")
        : "";
  const requested = new Set(scopeText.split(" ").filter(Boolean));
  return {
    clientName: clientNames[clientId] ?? null,
    scopes: cliScopes.filter((scope) => requested.has(scope.id)),
  };
}
