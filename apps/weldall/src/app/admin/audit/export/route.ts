import { listUserAuditEvents, requireAdminUser } from "@/server/admin/service";
import {
  auditCsv,
  auditSubjectMatches,
  listAuditEvents,
  parseAuditExportQuery,
  type AuditEventRecord,
} from "@/server/audit/service";
import { auth } from "@/server/auth/auth";

export const dynamic = "force-dynamic";

/** listAuditEvents caps a page at 200, so the export reads the whole selection one page at a time. */
const PAGE_SIZE = 200;

/**
 * Downloads the rows the audit table is showing. The admin layout does not run for a route handler,
 * so the same administrator check is applied here before anything is read.
 */
async function download(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return new Response("Sign in to read the audit log.", { status: 401 });
  }
  try {
    await requireAdminUser(session.user.id);
  } catch {
    return new Response("Administrator access is required.", { status: 403 });
  }

  const query = parseAuditExportQuery(new URL(request.url).searchParams);
  if (!query) return new Response("These audit filters are not valid.", { status: 400 });

  const filters = {
    from: query.from ? new Date(query.from) : undefined,
    to: query.to ? new Date(query.to) : undefined,
    eventType: query.eventType,
    outcome: query.outcome,
    sort: query.sort,
  };
  const rows: AuditEventRecord[] = [];
  // shortcut: the whole selection is built in memory before it is sent; stream it if a log ever
  // grows past what one response can hold.
  for (let page = 1; ; page += 1) {
    const result = query.userId
      ? await listUserAuditEvents(query.userId, { ...filters, page, pageSize: PAGE_SIZE })
      : await listAuditEvents({
          ...filters,
          page,
          pageSize: PAGE_SIZE,
          ...(query.email ? { email: query.email } : {}),
        });
    rows.push(...result.items.filter((event) => auditSubjectMatches(event, query.subject ?? "")));
    if (result.items.length < PAGE_SIZE || page * PAGE_SIZE >= result.total) break;
  }

  return new Response(auditCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename(query.userId)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function filename(userId: string | undefined): string {
  const day = new Date().toISOString().slice(0, 10);
  // The id comes from the URL and lands in a response header, so only its safe characters survive.
  const owner = userId?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  return `${owner ? `user-${owner}-` : ""}audit-events-${day}.csv`;
}

export const GET = download;
