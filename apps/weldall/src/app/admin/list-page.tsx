import { Text } from "@astryxdesign/core/Text";
import type { ReactNode } from "react";
import { HerocrumbsTitle } from "../_components/herocrumbs";

/**
 * The header every admin list page opens with: the page name, one sentence
 * saying what the list holds, then the list. The list keeps its own count,
 * action row and named region, so a page never prints two of any of them.
 */
export function ListPage({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <HerocrumbsTitle title={title} />
      {description ? (
        <Text as="p" color="secondary">
          {description}
        </Text>
      ) : null}
      {children}
    </>
  );
}
