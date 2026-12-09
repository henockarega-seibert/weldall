import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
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
  return (
    <div className="login-shell">
      <main className="login-panel login-auth-panel">
        <AppearanceSequence>
          <VStack gap={5} hAlign="stretch">
            <div data-appear>
              <WeldallLogo className="login-auth-logo" />
            </div>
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
          </VStack>
        </AppearanceSequence>
      </main>
    </div>
  );
}
