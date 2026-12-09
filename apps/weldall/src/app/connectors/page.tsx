import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { listManagedConnectorConfiguration } from "@/server/connectors/configuration";
import { PublicPage } from "../_components/public-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connectors",
};

/** The three fields this page shows; the rest of a connector's configuration stays in administration. */
type ConnectorState = { key: string; name: string; enabled: boolean };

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
  { purpose: "List the connectors you can connect to:", command: "weldall connectors" },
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
      <VStack gap={2} hAlign="start">
        {commands.map(({ purpose, command }) => (
          <div key={command}>
            <Text color="secondary">{purpose}</Text>
            <code className="block select-all whitespace-pre-wrap font-mono">{command}</code>
          </div>
        ))}
      </VStack>
      {isAdmin ? (
        <VStack gap={2} hAlign="start">
          <Heading level={2}>Connector list</Heading>
          {connectors.length === 0 ? (
            <Text color="secondary">No connector is configured yet.</Text>
          ) : (
            <>
              <Text color="secondary">
                {`${enabled} of ${connectors.length} connectors enabled.`}
              </Text>
              <ul className="flex flex-col gap-2">
                {connectors.map((connector) => (
                  <li key={connector.key} className="flex flex-wrap items-center gap-2">
                    <span>{connector.name}</span>
                    <code className="font-mono">{connector.key}</code>
                    <Badge
                      label={connector.enabled ? "Enabled" : "Disabled"}
                      variant={connector.enabled ? "success" : "neutral"}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
          <Link href="/admin/connectors" className="underline">
            Manage connectors in administration
          </Link>
        </VStack>
      ) : (
        <Text color="secondary">Ask an administrator to add a service you need.</Text>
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

  // The connector list is administrator state, so a reader without the capability never loads it.
  const connectors = isAdmin
    ? (await listManagedConnectorConfiguration()).connectors.map(({ config }) => ({
        key: config.key,
        name: config.name,
        enabled: config.enabled,
      }))
    : [];

  return (
    <PublicPage>
      <ConnectorsNotice isAdmin={isAdmin} connectors={connectors} />
    </PublicPage>
  );
}
