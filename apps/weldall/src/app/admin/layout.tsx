import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth/auth";
import { requireAdminUser } from "@/server/admin/service";
import { canViewStatistics } from "@/server/statistics/access";
import { AdminFrame } from "../_components/admin-frame";
import { AdminPageChrome } from "../_components/herocrumbs";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.id) return redirect("/login");
  try {
    await requireAdminUser(session.user.id);
  } catch {
    return redirect("/access-denied");
  }

  const showStatistics = await canViewStatistics(session.user.email);

  return (
    <AdminFrame canViewStatistics={showStatistics}>
      <AdminPageChrome>{children}</AdminPageChrome>
    </AdminFrame>
  );
}
