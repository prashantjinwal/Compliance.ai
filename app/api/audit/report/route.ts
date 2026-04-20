import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { NextResponse } from "next/server";
import { z } from "zod";

import { withPermission } from "@/lib/auth/permissions";
import { buildAuditSummary, getAuditLogsForExport } from "@/lib/audit/service";
import { AuditReportDocument } from "@/lib/audit/report-document";
import { prisma } from "@/lib/db/prisma";

export const runtime = "nodejs";

const bodySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional()
});

function formatDateRangeLabel(from?: string, to?: string) {
  if (from && to) {
    return `${from} to ${to}`;
  }

  if (from) {
    return `From ${from}`;
  }

  if (to) {
    return `Until ${to}`;
  }

  return "All recorded activity";
}

export const POST = withPermission("audit:view", async (request, session) => {
  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const parsedBody = bodySchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return NextResponse.json({ error: "Invalid report payload" }, { status: 400 });
  }

  const [organization, items] = await Promise.all([
    prisma.organization.findUnique({
      where: {
        id: session.user.organizationId
      },
      select: {
        name: true
      }
    }),
    getAuditLogsForExport(session.user.organizationId, {
      from: parsedBody.data.from,
      to: parsedBody.data.to
    })
  ]);

  if (!organization) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  const summary = buildAuditSummary(items);
  const document = React.createElement(AuditReportDocument, {
    organizationName: organization.name,
    dateRangeLabel: formatDateRangeLabel(parsedBody.data.from, parsedBody.data.to),
    generatedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
    summary,
    items: items.map((item) => ({
      ...item,
      user: item.user
        ? {
            name: item.user.name,
            email: item.user.email
          }
        : null
    }))
  }) as React.ReactElement;
  const buffer = await renderToBuffer(document);
  const pdfBytes = new Uint8Array(buffer);

  return new NextResponse(pdfBytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="complianceiq-audit-report-${new Date().toISOString().slice(0, 10)}.pdf"`
    }
  });
});
