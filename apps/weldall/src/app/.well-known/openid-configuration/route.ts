import { oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/server/auth/auth";
import { publicDiscoveryMetadata } from "@/server/oauth/metadata";
import { withRequestLogging } from "@/server/observability/http";

// Same reason as the authorization-server route: the inferred auth type omits the
// plugin endpoints the library requires structurally.
type MetadataAuth = Parameters<typeof oauthProviderOpenIdConfigMetadata>[0];

const providerMetadata = oauthProviderOpenIdConfigMetadata(auth as unknown as MetadataAuth);

async function get(request: Request) {
  const response = await providerMetadata(request);
  if (!response.ok) return response;
  return Response.json(publicDiscoveryMetadata(await response.json()), {
    headers: response.headers,
  });
}

export const GET = withRequestLogging("/.well-known/openid-configuration", get, {
  successLevel: "debug",
});
