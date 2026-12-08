import type { Metadata } from "next";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { PublicPage } from "../_components/public-page";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = {
  title: "Access denied",
};

export default function AccessDeniedPage() {
  return (
    <PublicPage>
      <VStack gap={4} hAlign="start">
        <Heading level={1}>Administrator access required</Heading>
        <Text color="secondary">
          Your verified email does not have the weldall:administer scope. An administrator must
          grant it before you can open the administration area.
        </Text>
        <SignOutButton />
        <Link href="/skills" className="underline">
          Back to skills
        </Link>
      </VStack>
    </PublicPage>
  );
}
