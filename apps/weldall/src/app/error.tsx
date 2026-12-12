"use client";

import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { WeldallLogo } from "./_components/weldall-logo";

/** Shows only a generic message and the server-generated digest; never the exception message. */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="login-shell">
      <main className="login-panel">
        <VStack gap={4} hAlign="stretch">
          <WeldallLogo className="login-auth-logo" />
          <Heading level={1}>Something went wrong</Heading>
          <Text color="secondary">
            This page could not be loaded. Try again; if it keeps failing, an administrator can look
            up the reference below in the server logs.
          </Text>
          {error.digest ? <Text color="secondary">Reference: {error.digest}</Text> : null}
          <Button label="Try again" onClick={reset} variant="primary" />
          <Link href="/skills" className="underline">
            Back to skills
          </Link>
        </VStack>
      </main>
    </div>
  );
}
