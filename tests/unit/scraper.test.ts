import crypto from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  fetchWithRetryMock,
  federalSourceMock,
  eurLexSourceMock,
  secSourceMock,
  gdprSourceMock,
  regulationFindUniqueMock,
  regulationUpsertMock,
  organizationFindFirstMock,
  getOrganizationBySlugMock,
  enqueueProcessRegulationJobMock,
  incrementAllSourcesFailureCountMock,
  resetAllSourcesFailureCountMock,
  sendAllSourcesFailedAlertMock,
  logActionMock
} = vi.hoisted(() => ({
  fetchWithRetryMock: vi.fn(),
  federalSourceMock: vi.fn(),
  eurLexSourceMock: vi.fn(),
  secSourceMock: vi.fn(),
  gdprSourceMock: vi.fn(),
  regulationFindUniqueMock: vi.fn(),
  regulationUpsertMock: vi.fn(),
  organizationFindFirstMock: vi.fn(),
  getOrganizationBySlugMock: vi.fn(),
  enqueueProcessRegulationJobMock: vi.fn(),
  incrementAllSourcesFailureCountMock: vi.fn(),
  resetAllSourcesFailureCountMock: vi.fn(),
  sendAllSourcesFailedAlertMock: vi.fn(),
  logActionMock: vi.fn()
}));

vi.mock("@/lib/jobs/sources/shared", () => ({
  fetchWithRetry: fetchWithRetryMock,
  normalizeText: (value: string | null | undefined, fallback: string) => value?.trim() || fallback
}));

vi.mock("@/lib/jobs/sources/federal-register", () => ({
  fetchFederalRegisterRegulations: federalSourceMock
}));

vi.mock("@/lib/jobs/sources/eur-lex", () => ({
  fetchEurLexRegulations: eurLexSourceMock
}));

vi.mock("@/lib/jobs/sources/sec", () => ({
  fetchSecRegulations: secSourceMock
}));

vi.mock("@/lib/jobs/sources/gdpr", () => ({
  fetchGdprRegulations: gdprSourceMock
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    regulation: {
      findUnique: regulationFindUniqueMock,
      upsert: regulationUpsertMock
    },
    organization: {
      findFirst: organizationFindFirstMock
    }
  }
}));

vi.mock("@/lib/db/queries", () => ({
  getOrganizationBySlug: getOrganizationBySlugMock
}));

vi.mock("@/lib/jobs/queue", () => ({
  enqueueProcessRegulationJob: enqueueProcessRegulationJobMock,
  incrementAllSourcesFailureCount: incrementAllSourcesFailureCountMock,
  resetAllSourcesFailureCount: resetAllSourcesFailureCountMock,
  sendAllSourcesFailedAlert: sendAllSourcesFailedAlertMock
}));

vi.mock("@/lib/audit/logger", () => ({
  logAction: logActionMock
}));

vi.mock("@/lib/utils/env", () => ({
  env: {
    DEFAULT_ORGANIZATION_SLUG: "acme-financial"
  }
}));

import { runAll } from "@/lib/jobs/scraper";

function createScrapedRegulation(overrides?: Record<string, unknown>) {
  return {
    externalId: "federal-register:2026-0001",
    title: "Capital reserve update",
    summary: "New reserve obligations for regulated institutions.",
    fullText: "New reserve obligations for regulated institutions.",
    source: "FEDERAL_REGISTER",
    sourceUrl: "https://example.com/regulation",
    jurisdiction: "United States",
    category: "Treasury",
    effectiveDate: new Date("2026-04-01T00:00:00.000Z"),
    publishedDate: new Date("2026-03-28T00:00:00.000Z"),
    status: "ACTIVE",
    industries: ["financial-services"],
    organizationId: null,
    ...overrides
  };
}

describe("fetchFederalRegisterRegulations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("parses and filters the Federal Register API response correctly", async () => {
    const { fetchFederalRegisterRegulations } =
      await vi.importActual<typeof import("@/lib/jobs/sources/federal-register")>(
        "@/lib/jobs/sources/federal-register"
      );

    fetchWithRetryMock.mockResolvedValue({
      json: async () => ({
        results: [
          {
            document_number: "2026-0001",
            title: "Important final rule",
            abstract: "A major regulatory update.",
            html_url: "https://federalregister.gov/documents/2026-0001",
            publication_date: "2026-04-18",
            effective_on: "2026-05-01",
            agencies: [{ name: "Treasury" }],
            type: "RULE",
            significant: true
          },
          {
            document_number: "2026-0002",
            title: "Non-significant notice",
            abstract: "Should be filtered out.",
            html_url: "https://federalregister.gov/documents/2026-0002",
            publication_date: "2026-04-18",
            effective_on: null,
            agencies: [{ name: "SEC" }],
            type: "NOTICE",
            significant: false
          }
        ]
      })
    });

    const result = await fetchFederalRegisterRegulations();

    expect(result.source).toBe("FEDERAL_REGISTER");
    expect(result.regulations).toHaveLength(1);
    expect(result.regulations[0]).toEqual(
      expect.objectContaining({
        externalId: "federal-register:2026-0001",
        title: "Important final rule",
        status: "ACTIVE",
        category: "Treasury"
      })
    );
  });
});

describe("runAll", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getOrganizationBySlugMock.mockResolvedValue({ id: "org-1" });
    organizationFindFirstMock.mockResolvedValue({ id: "org-1" });
    eurLexSourceMock.mockResolvedValue({ source: "EUR_LEX", regulations: [] });
    secSourceMock.mockResolvedValue({ source: "SEC", regulations: [] });
    gdprSourceMock.mockResolvedValue({ source: "GDPR", regulations: [] });
    incrementAllSourcesFailureCountMock.mockResolvedValue(1);
    resetAllSourcesFailureCountMock.mockResolvedValue(undefined);
    sendAllSourcesFailedAlertMock.mockResolvedValue(undefined);
    enqueueProcessRegulationJobMock.mockResolvedValue(undefined);
  });

  it("skips unchanged regulations when the computed hash matches", async () => {
    const regulation = createScrapedRegulation();
    const expectedHash = crypto
      .createHash("sha256")
      .update(`${regulation.title}\n${regulation.fullText}`)
      .digest("hex");

    federalSourceMock.mockResolvedValue({
      source: "FEDERAL_REGISTER",
      regulations: [regulation]
    });
    regulationFindUniqueMock.mockResolvedValue({
      id: "reg-1",
      hash: expectedHash
    });

    const stats = await runAll();

    expect(stats.fetched).toBe(1);
    expect(stats.new).toBe(0);
    expect(stats.updated).toBe(0);
    expect(regulationUpsertMock).not.toHaveBeenCalled();
    expect(enqueueProcessRegulationJobMock).not.toHaveBeenCalled();
  });

  it("upserts and queues new regulations", async () => {
    const regulation = createScrapedRegulation();

    federalSourceMock.mockResolvedValue({
      source: "FEDERAL_REGISTER",
      regulations: [regulation]
    });
    regulationFindUniqueMock.mockResolvedValue(null);
    regulationUpsertMock.mockResolvedValue({
      id: "reg-1"
    });

    const stats = await runAll();

    expect(stats.new).toBe(1);
    expect(stats.updated).toBe(0);
    expect(stats.queued).toBe(1);
    expect(regulationUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          externalId: regulation.externalId
        }
      })
    );
    expect(enqueueProcessRegulationJobMock).toHaveBeenCalledWith("reg-1");
  });

  it("continues processing when one source fails", async () => {
    federalSourceMock.mockRejectedValue(new Error("Federal Register unavailable"));
    eurLexSourceMock.mockResolvedValue({
      source: "EUR_LEX",
      regulations: [createScrapedRegulation({ externalId: "eur-lex:1", source: "EUR_LEX" })]
    });
    regulationFindUniqueMock.mockResolvedValue(null);
    regulationUpsertMock.mockResolvedValue({
      id: "reg-eu-1"
    });

    const stats = await runAll();

    expect(stats.errors).toContain("FEDERAL_REGISTER: Federal Register unavailable");
    expect(stats.new).toBe(1);
    expect(stats.queued).toBe(1);
    expect(resetAllSourcesFailureCountMock).toHaveBeenCalledTimes(1);
  });

  it("tracks consecutive full-source failures and alerts after the third failure", async () => {
    federalSourceMock.mockRejectedValue(new Error("Federal Register unavailable"));
    eurLexSourceMock.mockRejectedValue(new Error("EUR-Lex unavailable"));
    secSourceMock.mockRejectedValue(new Error("SEC unavailable"));
    gdprSourceMock.mockRejectedValue(new Error("GDPR unavailable"));
    incrementAllSourcesFailureCountMock.mockResolvedValue(3);

    const stats = await runAll();

    expect(stats.new).toBe(0);
    expect(stats.queued).toBe(0);
    expect(incrementAllSourcesFailureCountMock).toHaveBeenCalledTimes(1);
    expect(sendAllSourcesFailedAlertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        count: 3
      })
    );
    expect(logActionMock).toHaveBeenCalled();
  });
});
