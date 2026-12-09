import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ManagedConfiguration } from "./configuration-page";

// The public /connectors page already owns "Connectors", so the admin tab says
// which of the two it is.
const title = "Admin connectors";

export const metadata: Metadata = { title };

export default function Page() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <ManagedConfiguration />
    </>
  );
}
