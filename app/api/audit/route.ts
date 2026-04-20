import { NextResponse } from "next/server";

import { withPermission } from "@/lib/auth/permissions";
import { getAuditLogPage, parseAuditFilters } from "@/lib/audit/service";

export const GET = withPermission("audit:view", async (request, session) => {
  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const filters = parseAuditFilters(new URL(request.url).searchParams);
  const payload = await getAuditLogPage(session.user.organizationId, filters);

  return NextResponse.json(payload);
});
