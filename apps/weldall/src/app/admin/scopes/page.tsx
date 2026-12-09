import type { Metadata } from "next";
import { HerocrumbsTitle } from "../../_components/herocrumbs";
import { ScopesTable } from "./scopes-table";

// The public /scopes page already owns "Scopes", so the admin tab says which of
// the two it is.
const title = "Admin scopes";

export const metadata: Metadata = { title };

export default function ScopesPage() {
  return (
    <>
      <HerocrumbsTitle title={title} />
      <ScopesTable />
    </>
  );
}
