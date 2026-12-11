"use client";

import { useEffect } from "react";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Stack";
import { usePathname } from "next/navigation";
import { adminRouteTitle, applyDocumentTitle, HerocrumbsTitle } from "../_components/herocrumbs";

/**
 * The collections whose detail route can call `notFound()`. A typo such as `/admin/machinesx` is
 * not one of them, so the boundary never links back to the address that just failed.
 */
const OBJECT_COLLECTIONS = new Set([
  "assignments",
  "client-policies",
  "connections",
  "group-assignments",
  "login-providers",
  "machines",
  "resources",
  "skills",
  "users",
]);

/**
 * The boundary `notFound()` lands on for an admin route, so a missing object keeps the admin
 * sidebar and offers the overview instead of the skill directory's 404. The admin layout keeps the
 * shell around this page, and the shell heads a detail route with its collection's name; the
 * boundary names itself instead, so a missing machine is not presented as the machine list. An
 * address that belongs to no collection has no shell heading to replace, so the page adds one.
 * Either way the page leaves exactly one h1 and one tab title, "Not found".
 */
export default function AdminNotFound() {
  const pathname = usePathname();
  const collectionSlug = pathname.split("/")[2] ?? "";
  const collectionHref = OBJECT_COLLECTIONS.has(collectionSlug) ? `/admin/${collectionSlug}` : null;
  const collectionTitle = collectionHref ? adminRouteTitle(collectionHref) : null;
  const replacesShellHeading = adminRouteTitle(pathname) !== null;

  // The shell writes its heading to the tab, so an address it names nothing for needs the title here.
  useEffect(() => applyDocumentTitle("Page not found"), []);

  return (
    <VStack gap={4} hAlign="start">
      {replacesShellHeading ? (
        <HerocrumbsTitle title="Page not found" />
      ) : (
        <Heading level={1}>Page not found</Heading>
      )}
      <Text color="secondary">
        No administrator page answers <code>{pathname}</code>. The object it named may have been
        deleted or renamed.
      </Text>
      <Link href="/admin" className="underline">
        Back to overview
      </Link>
      {collectionHref && collectionTitle ? (
        <Link href={collectionHref} className="underline">
          Back to {collectionTitle}
        </Link>
      ) : null}
    </VStack>
  );
}
