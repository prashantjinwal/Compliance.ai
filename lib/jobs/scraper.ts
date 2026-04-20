import crypto from "node:crypto";

import type { RegulationSource } from "@prisma/client";

import {
  REGULATION_FETCHED,
  REGULATION_UPDATED,
  SCRAPER_ALL_SOURCES_FAILED,
  SCRAPER_RUN_COMPLETED,
  SCRAPER_SOURCE_ERROR
} from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";
import { getOrganizationBySlug } from "@/lib/db/queries";
import { enqueueProcessRegulationJob, incrementAllSourcesFailureCount, resetAllSourcesFailureCount, sendAllSourcesFailedAlert } from "@/lib/jobs/queue";
import { fetchEurLexRegulations } from "@/lib/jobs/sources/eur-lex";
import { fetchFederalRegisterRegulations } from "@/lib/jobs/sources/federal-register";
import { fetchGdprRegulations } from "@/lib/jobs/sources/gdpr";
import { fetchSecRegulations } from "@/lib/jobs/sources/sec";
import type { ScrapedRegulation, SourceResult } from "@/lib/jobs/sources/types";
import { env } from "@/lib/utils/env";

type SourceRunStats = {
  source: RegulationSource;
  fetched: number;
  new: number;
  updated: number;
  errors: string[];
};

export type ScrapeRunStats = {
  fetched: number;
  new: number;
  updated: number;
  queued: number;
  errors: string[];
  perSource: SourceRunStats[];
};

const sourceFetchers: Array<() => Promise<SourceResult>> = [
  fetchFederalRegisterRegulations,
  fetchEurLexRegulations,
  fetchSecRegulations,
  fetchGdprRegulations
];

function regulationHash(regulation: Pick<ScrapedRegulation, "title" | "fullText">) {
  return crypto
    .createHash("sha256")
    .update(`${regulation.title}\n${regulation.fullText}`)
    .digest("hex");
}

async function getAuditOrganizationId() {
  const organization =
    (await getOrganizationBySlug(env.DEFAULT_ORGANIZATION_SLUG)) ??
    (await prisma.organization.findFirst({
      select: { id: true },
      orderBy: { createdAt: "asc" }
    }));

  return organization?.id ?? null;
}

async function logScraperAudit(
  organizationId: string | null,
  action: string,
  metadata: Record<string, unknown>
) {
  if (!organizationId) {
    console.error("Skipping AuditLog entry because no organization exists", {
      action,
      metadata
    });
    return;
  }

  await logAction({
    organizationId,
    action,
    entityType: "SCRAPER",
    entityId: "regulation-ingestion",
    metadata
  });
}

async function upsertRegulation(regulation: ScrapedRegulation) {
  const hash = regulationHash(regulation);
  const existing = await prisma.regulation.findUnique({
    where: { externalId: regulation.externalId },
    select: {
      id: true,
      hash: true,
      _count: {
        select: {
          chunks: true
        }
      }
    }
  });

  if (existing?.hash === hash && existing._count.chunks > 0) {
    return {
      status: "unchanged" as const,
      regulationId: existing.id
    };
  }

  const saved = await prisma.regulation.upsert({
    where: { externalId: regulation.externalId },
    update: {
      ...regulation,
      hash
    },
    create: {
      ...regulation,
      hash
    },
    select: { id: true }
  });

  return {
    status:
      existing && existing._count.chunks === 0
        ? ("reprocessed" as const)
        : existing
          ? ("updated" as const)
          : ("new" as const),
    regulationId: saved.id
  };
}

async function processSourceResult(result: SourceResult) {
  const sourceStats: SourceRunStats = {
    source: result.source,
    fetched: result.regulations.length,
    new: 0,
    updated: 0,
    errors: []
  };

  let queued = 0;

  for (const regulation of result.regulations) {
    try {
      const upserted = await upsertRegulation(regulation);

      if (upserted.status === "new") {
        sourceStats.new += 1;
      } else if (
        upserted.status === "updated" ||
        upserted.status === "reprocessed"
      ) {
        sourceStats.updated += 1;
      } else {
        continue;
      }

      await enqueueProcessRegulationJob(upserted.regulationId);
      queued += 1;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown regulation upsert error";
      sourceStats.errors.push(
        `${regulation.externalId}: ${message}`
      );
    }
  }

  return {
    sourceStats,
    queued
  };
}

async function enqueueChunkBackfillForExistingRegulations() {
  const regulationsMissingChunks = await prisma.regulation.findMany({
    where: {
      chunks: {
        none: {}
      }
    },
    select: {
      id: true,
      source: true
    },
    orderBy: {
      updatedAt: "desc"
    },
    take: 50
  });

  let queued = 0;
  const queuedBySource = new Map<RegulationSource, number>();

  for (const regulation of regulationsMissingChunks) {
    await enqueueProcessRegulationJob(regulation.id);
    queued += 1;
    queuedBySource.set(
      regulation.source,
      (queuedBySource.get(regulation.source) ?? 0) + 1
    );
  }

  return {
    queued,
    queuedBySource
  };
}

export async function runAll(): Promise<ScrapeRunStats> {
  const auditOrganizationId = await getAuditOrganizationId();
  const settled = await Promise.allSettled(sourceFetchers.map((fetcher) => fetcher()));

  const stats: ScrapeRunStats = {
    fetched: 0,
    new: 0,
    updated: 0,
    queued: 0,
    errors: [],
    perSource: []
  };

  const allSourceErrors: string[] = [];
  let succeededSources = 0;

  for (const [index, settlement] of settled.entries()) {
    if (settlement.status === "fulfilled") {
      succeededSources += 1;
      const processed = await processSourceResult(settlement.value);

      stats.fetched += processed.sourceStats.fetched;
      stats.new += processed.sourceStats.new;
      stats.updated += processed.sourceStats.updated;
      stats.queued += processed.queued;
      stats.perSource.push(processed.sourceStats);

      if (processed.sourceStats.errors.length > 0) {
        allSourceErrors.push(...processed.sourceStats.errors);
      }

      continue;
    }

    const sourceName =
      ["FEDERAL_REGISTER", "EUR_LEX", "SEC", "GDPR"][index] ?? `SOURCE_${index + 1}`;
    const message =
      settlement.reason instanceof Error
        ? settlement.reason.message
        : "Unknown source error";

    stats.perSource.push({
      source: sourceName as RegulationSource,
      fetched: 0,
      new: 0,
      updated: 0,
      errors: [message]
    });
    allSourceErrors.push(`${sourceName}: ${message}`);
  }

  stats.errors = allSourceErrors;

  if (succeededSources === 0) {
    const count = await incrementAllSourcesFailureCount();

    await logScraperAudit(auditOrganizationId, SCRAPER_ALL_SOURCES_FAILED, {
      failureCount: count,
      errors: allSourceErrors
    });

    if (count >= 3) {
      await sendAllSourcesFailedAlert({
        count,
        errors: allSourceErrors
      });
    }
  } else {
    await resetAllSourcesFailureCount();
  }

  for (const error of allSourceErrors) {
    await logScraperAudit(auditOrganizationId, SCRAPER_SOURCE_ERROR, {
      error
    });
  }

  if (stats.queued === 0) {
    const backfill = await enqueueChunkBackfillForExistingRegulations();

    stats.queued += backfill.queued;

    if (backfill.queued > 0) {
      for (const sourceStat of stats.perSource) {
        sourceStat.updated += backfill.queuedBySource.get(sourceStat.source) ?? 0;
      }

      await logScraperAudit(auditOrganizationId, REGULATION_UPDATED, {
        mode: "embedding-backfill",
        queued: backfill.queued,
        queuedBySource: Object.fromEntries(backfill.queuedBySource)
      });
    }
  }

  await logScraperAudit(auditOrganizationId, SCRAPER_RUN_COMPLETED, {
    fetched: stats.fetched,
    new: stats.new,
    updated: stats.updated,
    queued: stats.queued,
    perSource: stats.perSource
  });

  if (stats.fetched > 0) {
    await logScraperAudit(auditOrganizationId, REGULATION_FETCHED, {
      source: "multi-source",
      fetched: stats.fetched,
      queued: stats.queued
    });
  }

  if (stats.updated > 0 || stats.new > 0) {
    await logScraperAudit(auditOrganizationId, REGULATION_UPDATED, {
      new: stats.new,
      updated: stats.updated
    });
  }

  console.info("ComplianceIQ scrape run complete", stats);

  return stats;
}
