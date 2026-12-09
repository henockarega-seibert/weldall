import type { Metadata } from "next";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { WELDALL_CLIENT_ID, WELDALL_ISSUER } from "@/server/oauth/constants";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { CliSettings } from "./cli-settings";

// This page edits how the CLI looks. The CLI is installed from /install, so the
// tab and the herocrumb are named for the appearance, not for the CLI.
const title = "CLI appearance";
const discoveryUrl = `${WELDALL_ISSUER}/.well-known/oauth-authorization-server`;

export const metadata: Metadata = { title };

export default function CliPage() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <section className="grid gap-2" aria-labelledby="cli-identity-title">
        <Heading level={2} id="cli-identity-title">
          What a client needs
        </Heading>
        <Text color="secondary">
          A client needs the issuer below. It reads its endpoints from the discovery document and
          presents the client id, so no endpoint is configured by hand.
        </Text>
        <dl className="m-0 grid gap-2">
          <div>
            <dt className="font-semibold">Issuer</dt>
            <dd className="m-0">
              <code className="select-all font-mono">{WELDALL_ISSUER}</code>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Discovery document</dt>
            <dd className="m-0">
              <code className="select-all font-mono">{discoveryUrl}</code>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Client id</dt>
            <dd className="m-0">
              <code className="select-all font-mono">{WELDALL_CLIENT_ID}</code>
            </dd>
          </div>
        </dl>
        <Text color="secondary">
          The CLI signs in with <code className="select-all font-mono">{WELDALL_CLIENT_ID}</code> at
          this issuer; a resource instead gets its own{" "}
          <code className="select-all font-mono">{"weldall-cli-at-<resource>"}</code> id, registered
          at the authorization server of that resource as its downstream client ID, so the two are
          not interchangeable.
        </Text>
        <Text color="secondary">
          To install the CLI, point it at this issuer and sign in, follow the{" "}
          <Link href="/install" className="underline">
            CLI install guide
          </Link>
          .
        </Text>
      </section>
      <CliSettings />
    </>
  );
}
