import type { Metadata } from "next";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { WELDALL_ISSUER } from "@/server/oauth/constants";
import { PublicPage } from "../_components/public-page";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Install the CLI" };

/**
 * The install and login steps, as a page a person can read. /install.md serves the
 * same commands as raw markdown for an agent; cli-page.test.tsx holds the two
 * copies to each other.
 */
export const npmCommands = [
  "npm install --global @weldall/cli@latest",
  "weldall --version",
  `weldall config set-issuer ${WELDALL_ISSUER}`,
  "weldall login",
];

export const standaloneCommands = ["chmod +x ./weldall", "Unblock-File .\\weldall.exe"];

export default function InstallPage() {
  return (
    <PublicPage requiresSession={false}>
      <VStack gap={4} hAlign="start">
        <Heading level={1}>Install the Weldall CLI</Heading>
        <Text color="secondary">
          The CLI talks to this deployment at {WELDALL_ISSUER}. Installing it and signing in takes
          one command each.
        </Text>
        <VStack gap={2} hAlign="start">
          <Heading level={2}>npm (recommended)</Heading>
          <Text color="secondary">
            The npm package supports Ubuntu, Windows 10 version 1809 or newer, Windows Server 2019
            or newer, and current macOS releases. It requires Node.js 22.15 or newer.
          </Text>
          <code className="block select-all whitespace-pre-wrap font-mono">
            {npmCommands.join("\n")}
          </code>
        </VStack>
        <VStack gap={2} hAlign="start">
          <Heading level={2}>Standalone binaries (experimental)</Heading>
          <Text color="secondary">
            Standalone binaries require no Node.js, npm, or Bun. Initial targets are Linux x64,
            Windows x64, and macOS ARM64/x64. The macOS binaries are signed with a Seibert Developer
            ID certificate and notarized by Apple. Linux and Windows binaries are not signed yet. We
            are working on it.
          </Text>
          <Text color="secondary">
            Download the appropriate asset from{" "}
            <Link href="https://github.com/seibert-external/weldall/releases" className="underline">
              GitHub Releases
            </Link>
            , then make it executable on macOS or Linux:
          </Text>
          <code className="block select-all whitespace-pre-wrap font-mono">
            {standaloneCommands[0]}
          </code>
          <Text color="secondary">On Windows PowerShell, unblock the downloaded binary:</Text>
          <code className="block select-all whitespace-pre-wrap font-mono">
            {standaloneCommands[1]}
          </code>
        </VStack>
        <Text color="secondary">
          An agent reads the same steps from{" "}
          <Link href="/install.md" className="underline">
            the raw guide
          </Link>
          .
        </Text>
      </VStack>
    </PublicPage>
  );
}
