import type { Metadata } from "next";
import { headers } from "next/headers";
import { Link } from "@astryxdesign/core/Link";
import { Banner } from "@astryxdesign/core/Banner";
import { Text } from "@astryxdesign/core/Text";
import { auth } from "@/server/auth/auth";
import { listLoginProviders } from "@/server/admin/login-providers";
import { StatusBadge } from "../../_components/status-badge";
import { isDevelopmentFixture, type StatusInput } from "../../_components/status-badge-state";
import { LoginProvidersPage } from "./providers-page";

export const metadata: Metadata = { title: "Login providers" };

/** The two row states the status column can show, read from the same source as the cells. */
const statusLegend: readonly { status: StatusInput; meaning: string }[] = [
  { status: { state: "enabled" }, meaning: "Weldall offers this provider at sign-in." },
  {
    status: { state: "disabled", reason: "No client secret is stored." },
    meaning: "A disabled row states in the row why it is off.",
  },
];

/**
 * The entries this table earns. A state no row is in teaches the reader nothing, so it stays out;
 * with no row at all there is no state to read from, and the legend explains both.
 */
export function statusLegendFor(providers: readonly { enabled: boolean }[]) {
  if (!providers.length) return statusLegend;
  const states = new Set<string>(
    providers.map((provider) => (provider.enabled ? "enabled" : "disabled")),
  );
  return statusLegend.filter(({ status }) => states.has(status.state));
}

export default async function Page() {
  const session = await auth.api.getSession({ headers: await headers() });
  // The admin layout already refused a visitor without the administrator scope, and the table
  // reports its own load failure, so this decoration must never be why the page fails.
  const providers = session?.user.id
    ? await listLoginProviders(session.user.id).catch(() => [])
    : [];
  const fixtures = providers.filter(isDevelopmentFixture);
  const legend = statusLegendFor(providers);

  return (
    <>
      {fixtures.length > 0 ? (
        <Banner
          container="card"
          description={`${fixtures
            .map((provider) => `${provider.name} (${provider.issuer})`)
            .join(", ")} ${
            fixtures.length === 1 ? "is a development fixture" : "are development fixtures"
          }, not a production identity provider. Replace it with your own provider before a production deployment.`}
          status="warning"
          title="This deployment signs in through a test provider"
        />
      ) : null}
      <LoginProvidersPage />
      {legend.length ? (
        <details className="admin-explainer-disclosure">
          <summary className="cursor-pointer text-sm">What the Status column can say</summary>
          <div
            aria-label="Login provider status legend"
            className="grid gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-3"
            role="group"
          >
            {legend.map(({ status, meaning }) => (
              <div className="flex flex-wrap items-center gap-2" key={status.state}>
                <StatusBadge {...status} />
                <Text color="secondary" type="supporting">
                  {meaning}
                </Text>
              </div>
            ))}
          </div>
        </details>
      ) : null}
      <Text color="secondary">
        A provider asserts identity and grants no Weldall permissions. Scopes come from{" "}
        <Link href="/admin/assignments" className="underline">
          scope assignments
        </Link>{" "}
        or{" "}
        <Link href="/admin/group-assignments" className="underline">
          group assignments
        </Link>
        .
      </Text>
    </>
  );
}
