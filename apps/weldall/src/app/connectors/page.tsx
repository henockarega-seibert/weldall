import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { ATLASSIAN_MCP_SCOPES } from "@weldall/sdk/mcp";
import { StatusBadge } from "../_components/status-badge";
import type { StatusInput } from "../_components/status-badge-state";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { canAccessConnector } from "@/server/connectors/access";
import { ConnectorError, type ConnectorConfig } from "@/server/connectors/contracts";
import { listManagedConnectorConfiguration } from "@/server/connectors/configuration";
import { startConnection } from "@/server/connectors/core/connections";
import { authenticateConnectorBrowserActor } from "@/server/connectors/http";
import { WELDALL_ISSUER } from "@/server/oauth/constants";
import { ConnectButton, type ConnectResult } from "./connect-button";
import { scopeCatalog } from "@/server/connectors/providers/google/setup";
import { scopeCatalog as atlassianScopeCatalog } from "@/server/connectors/providers/atlassian/config";
import { scopeCatalog as microsoftScopeCatalog } from "@/server/connectors/providers/microsoft/setup";
import { PublicPage } from "../_components/public-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connectors",
};

/** What a reader sees of a connector; the rest of its configuration stays in administration. */
type ConnectorState = {
  key: string;
  name: string;
  status: StatusInput;
  /** Who may use it, in the sentence /admin/connectors prints for the same connector. */
  audience: string;
  /** The permission labels this connector offers, in the words the admin table uses. */
  permissions: string[];
};

/** An authenticated caller who holds no Weldall scope: the "everyone signed in" baseline. */
const noScopes = { scopeKeys: [] };

/** The relational shape canAccessConnector reads, rebuilt from the payload's scope keys. */
function requiredScopePolicy(requiredScopes: readonly string[]) {
  return { requiredScopes: requiredScopes.map((key) => ({ scope: { key } })) };
}

/**
 * Who may use a connector, in the words /admin/connectors prints for the same connector. The
 * sentence is not a second rule: it reports the verdict of canAccessConnector, the predicate
 * startConnection enforces, for a caller holding no Weldall scope. Stated once here and once in
 * admin/connectors/configuration-page.tsx, because a server page cannot call a function that lives
 * in a client module; both call that predicate, and connectors-permissions.test.tsx pins them to
 * it. The admin copy appends the holder count when its payload carries one, which this page has no
 * count to state.
 */
export function connectorAudience(requiredScopes: readonly string[]): string {
  return canAccessConnector({ connector: requiredScopePolicy(requiredScopes), actor: noScopes })
    ? "Everyone signed in"
    : `Anyone holding ${requiredScopes.join(", ")} can use it`;
}

/** A provider that needs no client secret was switched off; naming a missing secret would be wrong. */
export function connectorStatus({
  enabled,
  secretConfigured,
  secretRequired,
}: {
  enabled: boolean;
  secretConfigured: boolean;
  secretRequired: boolean;
}): StatusInput {
  if (enabled) return { state: "enabled" };
  return {
    state: "disabled",
    reason:
      !secretRequired || secretConfigured
        ? "Switched off by an administrator."
        : "No client secret is stored.",
  };
}

/**
 * Names each allowed provider permission, keeping ids the provider catalog does not describe.
 * Stated once here and once on /admin/connectors; keep both pages in step.
 */
function allowedPermissionLabels(config: ConnectorConfig): string[] {
  const labels = new Map<string, string>();
  if (config.type === "google") {
    for (const scope of scopeCatalog) labels.set(scope.id, scope.label);
  } else if (config.type === "microsoft") {
    for (const scope of microsoftScopeCatalog) labels.set(scope.id, scope.label);
  } else if (config.type === "atlassian") {
    for (const scope of atlassianScopeCatalog)
      labels.set(scope.id, scope.mode === "granular" ? `${scope.id} (granular)` : scope.label);
  } else {
    for (const scope of ATLASSIAN_MCP_SCOPES) labels.set(scope, scope);
  }
  return config.provider.allowedScopes.map((id) => labels.get(id) ?? id);
}

/** One sentence each: the two words differ by one letter, so the page defines both. */
const definitions = [
  {
    term: "Connector",
    definition:
      "A connector is one service an administrator has added to this installation, together with the permissions Weldall may use there.",
  },
  {
    term: "Connection",
    definition:
      "A connection is your own account at that service, linked to a connector so Weldall makes the calls as you.",
  },
];

/**
 * Starts the same authorization attempt `weldall connections connect` starts, for the signed-in
 * browser. The CLI's start route authenticates a DPoP-bound token only, so the page calls the
 * function that route calls, through the browser actor every connector browser route uses: the real
 * Origin header of the request must still name the issuer. The two headers below are the ones a
 * same-origin JSON write carries; a server action's own body is not JSON, and Next rejects a
 * cross-origin action before this runs.
 */
export async function connectConnector(connectorKey: string): Promise<ConnectResult> {
  "use server";
  try {
    const forwarded = new Headers();
    (await headers()).forEach((value, key) => forwarded.set(key, value));
    forwarded.set("content-type", "application/json");
    forwarded.set("x-weldall-csrf", "1");
    const request = new Request(`${WELDALL_ISSUER}/connectors`, {
      method: "POST",
      headers: forwarded,
    });
    const { setupUrl } = await startConnection({
      actor: await authenticateConnectorBrowserActor({ request }),
      // shortcut: a second account for the same connector needs the CLI's --name, upgrade when the
      // page grows a name field.
      input: { connector: connectorKey, name: connectorKey },
    });
    return { setupUrl };
  } catch (error) {
    return {
      error:
        error instanceof ConnectorError
          ? error.message
          : "The connection could not start. Reload the page and try again.",
    };
  }
}

/** One command per item, so a click selects one command and not the pair. */
const commands = [
  { purpose: "List the connectors available to you:", command: "weldall connectors" },
  {
    purpose: "Connect your own account to one of them:",
    command: "weldall connections connect <connector-key> --name <connection-name>",
  },
];

/**
 * The page body. It takes the capability flag and the list state, so no session field and no
 * request parameter can reach the copy.
 */
export function ConnectorsNotice({
  isAdmin,
  connectors,
  connect,
}: {
  isAdmin: boolean;
  connectors: ConnectorState[];
  /** Absent on a surface that cannot start a connection, so no control is offered there. */
  connect?: (connectorKey: string) => Promise<ConnectResult>;
}) {
  const enabled = connectors.filter((connector) => connector.status.state === "enabled").length;

  return (
    <VStack gap={4} hAlign="start">
      <Heading level={1}>Connectors</Heading>
      <Text color="secondary">
        You connect your own account to a connector, and Weldall then calls that service as you,
        with the credential kept encrypted on the server.
      </Text>
      <dl className="flex flex-col gap-2">
        {definitions.map(({ term, definition }) => (
          <div key={term}>
            <dt className="font-semibold">{term}</dt>
            <dd>{definition}</dd>
          </div>
        ))}
      </dl>
      <Text color="secondary">
        Everyone signed in here can use a connector. One that requires permissions is available only
        to people holding all of them, and a connection you create is yours alone.
      </Text>
      <VStack gap={2} hAlign="start">
        <Heading level={2}>Connector list</Heading>
        {connectors.length === 0 ? (
          <Text color="secondary">No connector is available yet.</Text>
        ) : (
          <>
            {isAdmin ? (
              <Text color="secondary">
                {`${enabled} of ${connectors.length} connectors enabled.`}
              </Text>
            ) : null}
            <Text color="secondary">
              Connecting opens the consent screen of the provider itself and links your own account
              there to that connector. It lets Weldall reach that service as you, for the
              permissions you approve on that screen, until you disconnect. What it creates is a
              personal connection: it is yours alone, and it does not connect the connector for
              anyone else.
            </Text>
            <ul className="flex flex-col gap-2">
              {connectors.map((connector) => (
                <li key={connector.key} className="flex flex-wrap items-center gap-2">
                  <span>{connector.name}</span>
                  <code className="font-mono">{connector.key}</code>
                  {isAdmin ? <StatusBadge {...connector.status} /> : null}
                  <span>{connector.audience}</span>
                  {connect && connector.status.state === "enabled" ? (
                    <ConnectButton connectorKey={connector.key} start={connect} />
                  ) : null}
                  <span className="flex flex-wrap items-center gap-1">
                    <Text color="secondary">Permissions:</Text>
                    {connector.permissions.length === 0 ? (
                      <Text color="secondary">None allowed</Text>
                    ) : (
                      connector.permissions.map((label) => (
                        <Badge key={label} label={label} variant="neutral" />
                      ))
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </VStack>
      <details>
        <summary className="cursor-pointer text-sm">For integrators</summary>
        <div className="flex flex-col gap-2 pt-2">
          <Text color="secondary">
            An administrator can also create a shared connection that several people use. From MCP,
            weldall:mcp together with all of its Weldall use scopes is the scope set that grants
            use, and every shared connection prints that set.
          </Text>
          <VStack gap={2} hAlign="start">
            <Heading level={2}>Connect from a terminal</Heading>
            <Text color="secondary">
              The CLI starts the same authorization flow. Use it to script a connection, or to give
              one a name of your own.
            </Text>
            {commands.map(({ purpose, command }) => (
              <div key={command}>
                <Text color="secondary">{purpose}</Text>
                <code className="block select-all whitespace-pre-wrap font-mono">{command}</code>
              </div>
            ))}
            <Text color="secondary">
              If the Weldall CLI is not installed yet, the{" "}
              <Link href="/install.md" className="underline">
                CLI install guide
              </Link>{" "}
              has the install and login steps.
            </Text>
          </VStack>
        </div>
      </details>
      {isAdmin ? (
        <Link href="/admin/connectors" className="underline">
          Manage connectors in administration
        </Link>
      ) : (
        <Text color="secondary">
          You can connect your own account, but only an administrator can add a connector. Ask an
          administrator for a service you need.
        </Text>
      )}
    </VStack>
  );
}

/**
 * The exact path /connectors. The connector proxy is a route handler at /connectors/[key], a
 * separate route this page does not touch.
 */
export default async function ConnectorsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.email) redirect("/login");
  const isAdmin = await isAdminEmail(session.user.email);

  // A reader without the capability gets the enabled connectors and their permissions, which the
  // CLI already prints; disabled rows, the count and the administration link stay with the admin.
  const configuration = await listManagedConnectorConfiguration();
  const connectors = configuration.connectors
    .map(({ config, secretConfigured }) => ({
      key: config.key,
      name: config.name,
      status: connectorStatus({
        enabled: config.enabled,
        secretConfigured,
        secretRequired: config.type !== "atlassian-mcp",
      }),
      audience: connectorAudience(config.requiredScopes),
      permissions: allowedPermissionLabels(config),
    }))
    .filter((connector) => isAdmin || connector.status.state === "enabled");

  return (
    <PublicPage>
      <ConnectorsNotice isAdmin={isAdmin} connectors={connectors} connect={connectConnector} />
    </PublicPage>
  );
}
