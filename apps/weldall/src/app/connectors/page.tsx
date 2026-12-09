import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { ATLASSIAN_MCP_SCOPES } from "@weldall/sdk/mcp";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import type { ConnectorConfig } from "@/server/connectors/contracts";
import { listManagedConnectorConfiguration } from "@/server/connectors/configuration";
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
  enabled: boolean;
  /** The permission labels this connector offers, in the words the admin table uses. */
  permissions: string[];
};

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
}: {
  isAdmin: boolean;
  connectors: ConnectorState[];
}) {
  const enabled = connectors.filter((connector) => connector.enabled).length;

  return (
    <VStack gap={4} hAlign="start">
      <Heading level={1}>Connectors</Heading>
      <Text color="secondary">
        Connectors let you call a service on behalf of your own account. Weldall keeps the
        credentials encrypted on the server and makes the calls, so provider tokens never reach the
        CLI.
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
        to people holding all of them, and a connection you create is yours alone. An administrator
        can also create a shared connection: from MCP, weldall:mcp together with all of its Weldall
        use scopes is the scope set that grants use.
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
            <ul className="flex flex-col gap-2">
              {connectors.map((connector) => (
                <li key={connector.key} className="flex flex-wrap items-center gap-2">
                  <span>{connector.name}</span>
                  <code className="font-mono">{connector.key}</code>
                  {isAdmin ? (
                    <Badge
                      label={connector.enabled ? "Enabled" : "Disabled"}
                      variant={connector.enabled ? "success" : "neutral"}
                    />
                  ) : null}
                  {connector.permissions.length === 0 ? (
                    <Text color="secondary">None allowed</Text>
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      {connector.permissions.map((label) => (
                        <Badge key={label} label={label} variant="neutral" />
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </VStack>
      <VStack gap={2} hAlign="start">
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
    .map(({ config }) => ({
      key: config.key,
      name: config.name,
      enabled: config.enabled,
      permissions: allowedPermissionLabels(config),
    }))
    .filter((connector) => isAdmin || connector.enabled);

  return (
    <PublicPage>
      <ConnectorsNotice isAdmin={isAdmin} connectors={connectors} />
    </PublicPage>
  );
}
