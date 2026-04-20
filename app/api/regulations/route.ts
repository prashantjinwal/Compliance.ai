import { RegulationSource, RegulationStatus } from "@prisma/client";
import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  listRegulationsByIdsForOrganization,
  listRegulationsFeed
} from "@/lib/db/queries";

export async function GET(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const rawPage = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const rawLimit = Number.parseInt(searchParams.get("limit") ?? "10", 10);
  const rawSource = searchParams.get("source");
  const rawStatus = searchParams.get("status");
  const rawJurisdiction = searchParams.get("jurisdiction")?.trim();
  const rawIds = searchParams.get("ids");
  const page = Number.isFinite(rawPage) ? rawPage : 1;
  const limit = Number.isFinite(rawLimit) ? rawLimit : 10;
  const source =
    rawSource && Object.values(RegulationSource).includes(rawSource as RegulationSource)
      ? rawSource
      : undefined;
  const status =
    rawStatus && Object.values(RegulationStatus).includes(rawStatus as RegulationStatus)
      ? rawStatus
      : undefined;

  if (rawIds) {
    const ids = rawIds
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

    const items = await listRegulationsByIdsForOrganization(session.user.organizationId, ids);

    return NextResponse.json({
      items: items.map((regulation) => ({
        id: regulation.id,
        title: regulation.title,
        source: regulation.source,
        jurisdiction: regulation.jurisdiction,
        status: regulation.status,
        summary: regulation.summary,
        sourceUrl: regulation.sourceUrl,
        effectiveDate: regulation.effectiveDate,
        publishedDate: regulation.publishedDate
      }))
    });
  }

  const regulations = await listRegulationsFeed(session.user.organizationId, {
    page,
    limit,
    source,
    status,
    jurisdiction: rawJurisdiction || undefined
  });

  return NextResponse.json(regulations);
}
