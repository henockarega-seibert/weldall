import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Link } from "@astryxdesign/core/Link";
import { headers } from "next/headers";
import { installationCompleted, publicLoginProviders } from "@/server/auth/login-service";
import { redirect } from "next/navigation";
import { explainedLoginError } from "@/lib/login-error-messages";
import { AppearanceSequence } from "../_components/appearance-sequence";
import { LoginOptions } from "./login-options";
import { WeldallLogo } from "../_components/weldall-logo";

export const dynamic = "force-dynamic";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  if (!(await installationCompleted())) {
    // Only an allowlisted explained code travels on; setup shows its message to the installer.
    const reason = explainedLoginError(query.loginError);
    redirect(query.loginError ? `/setup?failed=1${reason ? `&reason=${reason}` : ""}` : "/setup");
  }
  const loginProviders = await publicLoginProviders();
  // A visitor who already holds a session is sent on from here, and `/login?client=…` grants the
  // requested scopes to that session, so the page states which address it is about to act for.
  // Loaded after the installation gate: the auth module binds the deployment secrets at import.
  const { auth } = await import("@/server/auth/auth");
  const session = await auth.api.getSession({ headers: await headers() });
  const email = session?.user.email;
  return (
    <div className="login-shell">
      <main className="login-panel login-auth-panel">
        <AppearanceSequence>
          <VStack gap={5} hAlign="stretch">
            <div data-appear>
              <WeldallLogo className="login-auth-logo" />
            </div>
            {email ? (
              <div data-appear>
                <Text color="secondary">
                  {`Signed in as ${email}. `}
                  <Link href="/skills" className="underline">
                    Open the skills catalogue
                  </Link>
                </Text>
              </div>
            ) : null}
            {/* Sign-in is where a visitor first meets the product, and the catalogue it opens
                into never says what Weldall is; the first-run experience is a held decision. */}
            <div data-appear>
              <Text className="py-2">
                Weldall publishes your organization&apos;s agent skills and connects company APIs to
                the people, groups and machines that hold the scopes for them. Signing in opens the
                skills catalogue. There is no guided first-run setup, and nothing is configured
                here: setup happens once on the setup page and in the admin area.
              </Text>
            </div>
            <div data-appear>
              <LoginOptions providers={loginProviders} />
            </div>
            {/* A refused sign-in leaves the provider as the only record, so the page names where
                the person who cannot sign in finds the reason. */}
            <div data-appear>
              <Text color="secondary">
                If a sign-in is refused, Weldall writes no audit event for it. Your login
                provider&apos;s own sign-in log records the refusal and the reason: check it to
                learn why.
              </Text>
            </div>
          </VStack>
        </AppearanceSequence>
      </main>
    </div>
  );
}
