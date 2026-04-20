import { NextResponse } from "next/server";

import { withPermission } from "@/lib/auth/permissions";
import { getAuditLogsForExport, parseAuditFilters } from "@/lib/audit/service";

function escapeCsv(value: unknown) {
  const stringValue =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : JSON.stringify(value);

  return `"${stringValue.replaceAll("\"", "\"\"")}"`;
}

export const GET = withPermission("audit:view", async (request, session) => {
  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const filters = parseAuditFilters(new URL(request.url).searchParams);
  const items = await getAuditLogsForExport(session.user.organizationId, filters);
  const header = [
    "Timestamp",
    "User",
    "Action",
    "Entity Type",
    "Entity ID",
    "Entity",
    "Changes Summary",
    "Before",
    "After",
    "Metadata"
  ];

  const rows = items.map((item) => [
    item.createdAt.toISOString(),
    item.user?.name ?? item.user?.email ?? "System",
    item.action,
    item.entityType,
    item.entityId,
    item.entityLabel,
    item.summary,
    item.before,
    item.after,
    item.metadata
  ]);

  const csv = [header, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="complianceiq-audit-${new Date().toISOString().slice(0, 10)}.csv"`
    }
  });
});
