import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { isAdminEmail } from "@/server/admin/service";
import { auth } from "@/server/auth/auth";
import { PublicPage } from "../_components/public-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connectors",
};

/**
 * The explanation body. It takes only the admin flag, so no session field and no request
 * parameter can reach the copy.
 */
export function ConnectorsNotice({ isAdmin }: { isAdmin: boolean }) {
  return (
    <VStack gap={4} hAlign="start">
      <Heading level={1}>Connectors</Heading>
      <Text color="secondary">
        Connectors let you call a service on behalf of your own account. Weldall keeps the
        credentials encrypted on the server and makes the calls, so provider tokens never reach the
        CLI.
      </Text>
      <Text color="secondary">
        An administrator adds each connector, chooses the permissions it offers, and enables it. You
        cannot add one yourself, and the list of available connectors is not editable from here.
      </Text>
      <Text color="secondary">
        Once a connector is enabled, connect your own account and make a request:
      </Text>
      <code className="block select-all whitespace-pre-wrap font-mono">
        {"weldall connectors\nweldall connections connect <connector-key> --name <connection-name>"}
      </code>
      <Text color="secondary">
        Ask an administrator when a service you need is missing from that list.
      </Text>
      {isAdmin ? (
        <Link href="/admin/connectors" className="underline">
          Manage connectors in administration
        </Link>
      ) : null}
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

  return (
    <PublicPage>
      <ConnectorsNotice isAdmin={isAdmin} />
    </PublicPage>
  );
}
