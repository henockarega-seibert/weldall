import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { ConsentOptions } from "./consent-options";
import { describeConsentRequest } from "./consent-request";
import { WeldallLogo } from "../_components/weldall-logo";

export const dynamic = "force-dynamic";

export default async function Consent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const request = describeConsentRequest(await searchParams);
  return (
    <main className="login-shell">
      <section className="login-panel consent-panel" aria-labelledby="consent-heading">
        <VStack gap={4} hAlign="stretch">
          <WeldallLogo className="login-auth-logo" />
          <Heading level={1} id="consent-heading">
            Sign in to Weldall
          </Heading>
          <p>
            Approve only if you just started this sign-in yourself on this device, in the Weldall
            app, the desktop client or the CLI.
          </p>
          <section className="grid gap-2" aria-labelledby="consent-request-heading">
            <Heading level={2} id="consent-request-heading">
              {request.clientName
                ? `${request.clientName} is requesting access to your Weldall account`
                : "An application is requesting access to your Weldall account"}
            </Heading>
            {request.scopes.length ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {request.scopes.map((scope) => (
                  <li key={scope.id} className="grid gap-1">
                    <Text type="label">{scope.label}</Text>
                    <Text color="secondary">{scope.description}</Text>
                  </li>
                ))}
              </ul>
            ) : (
              <Text color="secondary">
                This request asks for no additional permissions beyond signing you in.
              </Text>
            )}
          </section>
          <ConsentOptions />
        </VStack>
      </section>
    </main>
  );
}
