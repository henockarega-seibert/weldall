import type { Metadata } from "next";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { RequestedPath } from "./_components/directory-primitive-search";
import { PublicPage } from "./_components/public-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PublicPage requiresSession={false}>
      <VStack gap={4} hAlign="start">
        <Heading level={1}>Page not found</Heading>
        <Text color="secondary">
          No page is published at <RequestedPath />. The skill, agent or app you followed may have
          been removed or renamed.
        </Text>
        <Text color="secondary">
          A missing scope hides a skill the same way.{" "}
          <Link href="/scopes" className="underline">
            The scopes page
          </Link>{" "}
          lists the ones you hold.
        </Text>
        <Link href="/skills" className="underline">
          Back to skills
        </Link>
      </VStack>
    </PublicPage>
  );
}
