import type { Metadata } from "next";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { WELDALL_CLIENT_ID, WELDALL_ISSUER } from "@/server/oauth/constants";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { CliSettings } from "./cli-settings";

// This page states the identity the CLI presents, prints the two commands that point the CLI at
// it, and edits the appearance the CLI reads. The CLI itself is installed from /install, the page
// the public header links.
const title = "CLI";
const discoveryUrl = `${WELDALL_ISSUER}/.well-known/oauth-authorization-server`;

/** The three values a reader pastes into another tool, each with its own copy control. */
export const cliValues = [
  { label: "Issuer", value: WELDALL_ISSUER },
  { label: "Discovery document", value: discoveryUrl },
  { label: "CLI client ID", value: WELDALL_CLIENT_ID },
] as const;

/** The two commands that point the CLI here and sign it in; the page prints both. */
export const cliCommands = [
  { label: "Point the CLI at this issuer", value: `weldall config set-issuer ${WELDALL_ISSUER}` },
  { label: "Sign in", value: "weldall login" },
] as const;

/**
 * One value or command with the copy control the design system renders for it. The group carries
 * the label, so the copy button is announced as the control for that value rather than as one of
 * several unlabelled copies.
 */
function CliBlock({ label, value }: { label: string; value: string }) {
  return (
    <div role="group" aria-label={label}>
      <CodeBlock code={value} title={label} width="100%" />
    </div>
  );
}

export const metadata: Metadata = { title };

export default function CliPage() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <section className="grid gap-2" aria-labelledby="cli-identity-title">
        <Heading level={2} id="cli-identity-title">
          What the CLI needs
        </Heading>
        <Text color="secondary">
          The CLI is an OAuth client. It reads its endpoints from the discovery document at the
          issuer below and presents the client ID below, so no endpoint is configured by hand.
        </Text>
        {cliValues.map((entry) => (
          <CliBlock key={entry.label} label={entry.label} value={entry.value} />
        ))}
        <Text color="secondary">
          Point the CLI at the issuer above and sign in. The copy control on each command copies the
          value with it, so you can paste the command as it stands.
        </Text>
        {cliCommands.map((entry) => (
          <CliBlock key={entry.label} label={entry.label} value={entry.value} />
        ))}
        <Text color="secondary">
          The CLI client requests five scopes: openid, profile, email, offline_access and
          weldall:scopes. The last one opens /api/me/cli, which serves the configuration and the
          instructions below. The CLI acts as the person who signed in, so it reaches only what that
          person&apos;s scopes already allow.
        </Text>
      </section>
      <section className="grid gap-2" aria-labelledby="cli-clients-title">
        <Heading level={2} id="cli-clients-title">
          Three clients, three objects
        </Heading>
        <Text color="secondary">
          These are not interchangeable. Which object a client ID names decides who owns it and what
          it may do.
        </Text>
        <dl className="m-0 grid gap-2">
          <div>
            <dt className="font-semibold">CLI client</dt>
            <dd className="m-0">
              <code className="select-all font-mono">{WELDALL_CLIENT_ID}</code>, the client ID this
              page configures. It belongs to the CLI installed on a workstation.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Downstream client</dt>
            <dd className="m-0">
              <code className="select-all font-mono">{"weldall-cli-at-<resource>"}</code>, one per
              resource, registered at the authorization server of that resource. It is the ID the
              resource issues to the CLI, not an ID the CLI presents here.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Machine client</dt>
            <dd className="m-0">
              A non-human client owned by this Weldall installation, with its own public keys on{" "}
              <Link href="/admin/machines" className="underline">
                Machine clients
              </Link>
              . It does not sign a person in and is never the CLI.
            </dd>
          </div>
        </dl>
        <Text color="secondary">
          To install the CLI, point it at this issuer and sign in. Then follow the{" "}
          <Link href="/install" className="underline">
            CLI install guide
          </Link>
          .
        </Text>
      </section>
      <section className="grid gap-2" aria-labelledby="cli-session-title">
        <Heading level={2} id="cli-session-title">
          Session and appendix
        </Heading>
        <Text color="secondary">
          Signing in gives the CLI a one-hour access token, which it refreshes before it expires,
          and a 30-day refresh token. Both stay on the device until{" "}
          <code className="select-all font-mono">weldall logout</code> removes them.
        </Text>
        <Text color="secondary">
          The appendix below is organization-wide instruction text. The CLI fetches it with the
          instructions of the groups that resolve for the signed-in person from{" "}
          <code className="select-all font-mono">/api/me/cli</code> and prints the combined text
          under Organization instructions in its help header. The 100,000-character limit covers the
          appendix alone.
        </Text>
      </section>
      <Text color="secondary">
        The two logo URLs below replace the Weldall wordmark at the top left of the header on the
        public pages, and the dark-mode URL is used instead when dark mode is on.
      </Text>
      <CliSettings />
    </>
  );
}
