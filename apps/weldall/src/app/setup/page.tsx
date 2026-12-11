import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { redirect } from "next/navigation";
import { callbackUrl, firstProviderId, installationCompleted } from "@/server/auth/login-service";
import { setupConfigurationIssues } from "@/server/auth/oidc-credentials";
import { explainedLoginError, loginErrorMessage } from "@/lib/login-error-messages";
import { SetupForm } from "./setup-form";
import { Link } from "@astryxdesign/core/Link";
import { WeldallLogo } from "../_components/weldall-logo";

export const dynamic = "force-dynamic";
export default async function Setup({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // A finished install has no setup page: the overview is where the access chain and the state of
  // each step are printed, and app/admin/layout.tsx keeps it signed-in and administrator-gated.
  if (await installationCompleted()) redirect("/admin");
  const query = await searchParams;
  // Only an allowlisted reason forwarded by /login after a failed first administrator login.
  const failure = query.failed === "1" ? explainedLoginError(query.reason) : undefined;
  const issues = setupConfigurationIssues();
  return (
    <div className="login-shell">
      <main className="login-panel setup-panel">
        <VStack gap={5} hAlign="stretch">
          <WeldallLogo className="login-auth-logo" />
          {/* A reader handed this address by IT lands on a form with no statement of what the
              product is; the first-run experience itself is a held decision, so this says so. */}
          <Text className="py-2">
            Weldall is the access layer between your employees&apos; agents and your company&apos;s
            APIs and skills: it publishes skills in one catalogue and decides which scopes each
            person, group and machine holds.
          </Text>
          {issues.length ? (
            <>
              <Banner
                container="card"
                status="error"
                title="Setup requires server configuration"
                description={`Missing or invalid: ${issues.join(", ")}. Ask the operator to configure these environment variables and restart Weldall, then reload this page.`}
              />
              <Text color="secondary">
                WELDALL_SETUP_TOKEN must be a base64url token generated from at least 32 random
                bytes. WELDALL_CREDENTIAL_ENCRYPTION_KEY must be a base64-encoded 32-byte key,
                shared with group-provider credentials. Keep the encryption key stable; never
                replace an existing key to retry setup.
              </Text>
            </>
          ) : (
            <>
              {failure ? (
                <Banner
                  container="card"
                  status="error"
                  title="First administrator login failed"
                  description={loginErrorMessage(failure)}
                />
              ) : null}
              <Text className="py-2">
                There is no guided first-run wizard, and this page is not the product: it configures
                the deployment. Connect a central OIDC provider here, probably your company&apos;s
                SSO provider like Entra or Google, and Weldall then opens the skills catalogue to
                everyone who signs in. Refer to the{" "}
                <Link href="https://docs.weldall.ai" target="blank" className="underline">
                  documentation
                </Link>{" "}
                for more information.
              </Text>
              <SetupForm callbackUrl={callbackUrl(firstProviderId())} />
            </>
          )}
        </VStack>
      </main>
    </div>
  );
}
