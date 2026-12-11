import type { Metadata } from "next";
import { Text } from "@astryxdesign/core/Text";
import { ListPage } from "../list-page";
import { ClientPoliciesPage } from "./client-policies-page";

export const metadata: Metadata = { title: "Client policies" };

export default function Page() {
  return (
    <ListPage
      title="Client policies"
      description={
        <>
          Client policies govern the Weldall desktop client, the app an employee installs with the
          Weldall extension. The{" "}
          <a className="underline" href="/admin/cli">
            CLI
          </a>{" "}
          and the{" "}
          <a className="underline" href="/admin/machines">
            machine clients
          </a>{" "}
          on other pages are OAuth clients, so their client IDs name token identities. The CLI
          prints the merged policy with <code className="text-sm">weldall policy</code>.
        </>
      }
    >
      <Text as="p" color="secondary">
        Each card prints what its policy sets. A setting a policy leaves out keeps the client&apos;s
        own value: the app keeps its approval mode and model list, the client&apos;s system check
        decides the sandbox and the shell, extensions stay as the client ships them, and no home
        skill is pinned.
      </Text>
      <ClientPoliciesPage />
    </ListPage>
  );
}
