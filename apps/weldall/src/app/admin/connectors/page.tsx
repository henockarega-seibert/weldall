import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ManagedConfiguration } from "./configuration-page";

// The nav, the heading and the tab all say the collection's one name.
const title = "Connectors";

export const metadata: Metadata = { title };

export default function Page() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <ManagedConfiguration />
    </>
  );
}
