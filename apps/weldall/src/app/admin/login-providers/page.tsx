import type { Metadata } from "next";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { LoginProvidersPage } from "./providers-page";

export const metadata: Metadata = { title: "Login providers" };

export default function Page() {
  return (
    <>
      <LoginProvidersPage />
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
