import type { RegulationSource, RegulationStatus } from "@prisma/client";

export type ScrapedRegulation = {
  externalId: string;
  title: string;
  summary: string;
  fullText: string;
  source: RegulationSource;
  sourceUrl: string;
  jurisdiction: string;
  category: string;
  effectiveDate: Date;
  publishedDate: Date;
  status: RegulationStatus;
  industries: string[];
  organizationId?: string | null;
};

export type SourceResult = {
  source: RegulationSource;
  regulations: ScrapedRegulation[];
};

