import { listUserAuditEvents, requireAdminUser } from "@/server/admin/service";
import {
  AUDIT_EXPORT_EVENT_TYPE,
  auditCsv,
  auditRequestIdentifiers,
  auditSubjectMatches,
  listAuditEvents,
  parseAuditExportQuery,
  prismaAuditWriter,
  type AuditEventRecord,
  type AuditExportQuery,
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
  let actor: { id: string; email: string };
  try {
    actor = await requireAdminUser(session.user.id);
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

  const identifiers = auditRequestIdentifiers(request);
  try {
    await prismaAuditWriter.write({
      eventType: AUDIT_EXPORT_EVENT_TYPE,
      actorType: "user",
      actorId: actor.id,
      actorEmail: actor.email,
      requestId: identifiers.requestId,
      ...(identifiers.correlationId ? { correlationId: identifiers.correlationId } : {}),
      outcome: "success",
      metadata: { filters: exportFilters(query), rowCount: rows.length },
    });
  } catch {
    // A bulk export of every address in the log is the one action that must leave a trace, so an
    // unrecorded export is refused rather than handed out.
    return new Response("The export could not be recorded, so no file was produced.", {
      status: 503,
    });
  }

  return new Response(`${exportPreamble(query, rows.length, actor.email)}${auditCsv(rows)}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename(query.userId)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-request-id": identifiers.requestId,
    },
  });
}

/** The filter set the row records, without the absent filters, so the row names what was asked. */
function exportFilters(query: AuditExportQuery): AuditExportQuery {
  return Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined),
  ) as AuditExportQuery;
}

/**
 * The file's own account of itself, so a reader who opens it alone can see the filters it answers,
 * the period those filters cover and how many rows it holds. Comment lines, because the first data
 * line stays the column header the parser and the tests expect.
 */
function exportPreamble(query: AuditExportQuery, rowCount: number, exporter: string): string {
  const lines = [
    "# Weldall audit export",
    `# rows: ${rowCount}`,
    `# period: ${exportPeriodText(query)}`,
    `# filters: ${exportFilterText(query)}`,
    `# exported by: ${oneLine(exporter)} at ${new Date().toISOString()}`,
  ];
  return `${lines.map(oneLine).join("\r\n")}\r\n`;
}

function exportPeriodText(query: AuditExportQuery): string {
  if (query.from && query.to) return `${query.from} to ${query.to}, both UTC`;
  if (query.from) return `from ${query.from} UTC`;
  if (query.to) return `until ${query.to} UTC`;
  return "all time, no date filter";
}

/** The filters, named by the query parameter that set them, so the file reads back as the link. */
function exportFilterText(query: AuditExportQuery): string {
  const filters = Object.entries(exportFilters(query))
    .filter(([key]) => key !== "from" && key !== "to" && key !== "sort")
    .map(([key, value]) => `${key}=${String(value)}`);
  return filters.length ? filters.join(", ") : "none";
}

/** A value from the URL lands on its own line in the file, so it never brings a line break. */
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ");
}

function filename(userId: string | undefined): string {
  const day = new Date().toISOString().slice(0, 10);
  // The id comes from the URL and lands in a response header, so only its safe characters survive.
  const owner = userId?.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  return `${owner ? `user-${owner}-` : ""}audit-events-${day}.csv`;
}

export const GET = download;
