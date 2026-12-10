import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";

/**
 * The boundary `notFound()` lands on for an admin route, so a missing object keeps the admin
 * sidebar and offers the overview instead of the skill directory's 404.
 */
export default function AdminNotFound() {
  return (
    <VStack gap={4} hAlign="start">
      <Heading level={1}>Page not found</Heading>
      <Text color="secondary">
        No administrator page answers this address. The object it named may have been deleted or
        renamed.
      </Text>
      <Link href="/admin" className="underline">
        Back to overview
      </Link>
    </VStack>
  );
}
