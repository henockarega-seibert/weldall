import type { Metadata } from "next";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { WeldallLogo } from "./_components/weldall-logo";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="login-shell">
      <main className="login-panel">
        <VStack gap={4} hAlign="stretch">
          <WeldallLogo className="login-auth-logo" />
          <Heading level={1}>Page not found</Heading>
          <Text color="secondary">
            The skill, agent or app you followed may have been removed or renamed. The directories
            list everything you still have access to.
          </Text>
          <Link href="/skills" className="underline">
            Back to skills
          </Link>
        </VStack>
      </main>
    </div>
  );
}
