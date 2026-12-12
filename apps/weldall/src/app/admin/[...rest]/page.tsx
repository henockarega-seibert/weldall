import { notFound } from "next/navigation";

/**
 * No admin collection answers this address. The catch-all exists so `notFound()` lands on the
 * `admin/not-found` boundary: an address with no route of its own otherwise falls through to the
 * root boundary, which renders the public shell and drops the admin sidebar.
 */
export default function AdminCatchAllPage() {
  notFound();
}
