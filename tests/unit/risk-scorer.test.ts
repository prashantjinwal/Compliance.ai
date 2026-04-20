import { RiskSeverity } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  generateContentMock,
  findUniqueMock,
  updateMock,
  logActionMock
} = vi.hoisted(() => ({
  generateContentMock: vi.fn(),
  findUniqueMock: vi.fn(),
  updateMock: vi.fn(),
  logActionMock: vi.fn()
}));

vi.mock("@/lib/utils/env", () => ({
  env: {
    GEMINI_API_KEY: "test-gemini-key"
  }
}));

vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: class GoogleGenerativeAIMock {
    getGenerativeModel() {
      return {
        generateContent: generateContentMock
      };
    }
  }
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    riskItem: {
      findUnique: findUniqueMock,
      update: updateMock
    }
  }
}));

vi.mock("@/lib/audit/logger", () => ({
  logAction: logActionMock
}));

import { rescoreRisk, scoreRisk } from "@/lib/ai/risk-scorer";

function createRiskItem(overrides?: Record<string, unknown>) {
  return {
    id: "risk-1",
    organizationId: "org-1",
    title: "GDPR Article 13 obligations",
    impactSummary: "The organization must update privacy notices quickly.",
    severity: RiskSeverity.MEDIUM,
    score: 6.2,
    confidence: 0.61,
    aiAnalysis: {
      affected_departments: ["Legal", "IT"]
    },
    organization: {
      id: "org-1",
      industry: "SAAS",
      size: "ENTERPRISE",
      country: "DE",
      _count: {
        riskItems: 11
      }
    },
    regulation: {
      title: "GDPR",
      summary: "Privacy obligations for user data",
      source: "GDPR",
      jurisdiction: "EU"
    },
    ...overrides
  };
}

describe("scoreRisk", () => {
  it("maps each score range to the expected severity", () => {
    expect(scoreRisk({ likelihood: 5, impact: 5 }).severity).toBe(RiskSeverity.CRITICAL);
    expect(scoreRisk({ likelihood: 4, impact: 4 }).severity).toBe(RiskSeverity.HIGH);
    expect(scoreRisk({ likelihood: 2, impact: 5 }).severity).toBe(RiskSeverity.MEDIUM);
    expect(scoreRisk({ likelihood: 1, impact: 2 }).severity).toBe(RiskSeverity.LOW);
  });

  it("bounds likelihood and impact inputs before scoring", () => {
    expect(scoreRisk({ likelihood: 9, impact: 0 })).toEqual({
      likelihood: 5,
      impact: 1,
      score: 0.2,
      severity: RiskSeverity.LOW
    });
  });
});

describe("rescoreRisk", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-19T09:00:00.000Z"));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns a 9+ score for a critical GDPR-style rescore and clamps confidence", async () => {
    findUniqueMock.mockResolvedValue(createRiskItem());
    generateContentMock.mockResolvedValue({
      response: {
        text: () =>
          JSON.stringify({
            risk_score: 9.6,
            severity: "CRITICAL",
            confidence: 1.4,
            rationale: "Tight GDPR obligations create immediate regulatory exposure."
          })
      }
    });
    updateMock.mockImplementation(async ({ data }: { data: { score: number; severity: RiskSeverity; confidence: number; aiAnalysis: unknown } }) => ({
      id: "risk-1",
      score: data.score,
      severity: data.severity,
      confidence: data.confidence,
      aiAnalysis: data.aiAnalysis
    }));

    const result = await rescoreRisk("risk-1");

    expect(result?.score).toBeGreaterThanOrEqual(9);
    expect(result?.severity).toBe(RiskSeverity.CRITICAL);
    expect(result?.confidence).toBeGreaterThanOrEqual(0);
    expect(result?.confidence).toBeLessThanOrEqual(1);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(logActionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "RISK_SCORE_UPDATED",
        entityType: "RiskItem",
        entityId: "risk-1"
      })
    );
  });

  it("supports low informational rescoring outcomes", async () => {
    findUniqueMock.mockResolvedValue(
      createRiskItem({
        title: "Informational security bulletin",
        severity: RiskSeverity.LOW,
        score: 3.5,
        confidence: 0.45
      })
    );
    generateContentMock.mockResolvedValue({
      response: {
        text: () =>
          JSON.stringify({
            risk_score: 2.4,
            severity: "INFORMATIONAL",
            confidence: 0.18,
            rationale: "This is primarily awareness and documentation work."
          })
      }
    });
    updateMock.mockImplementation(async ({ data }: { data: { score: number; severity: RiskSeverity; confidence: number; aiAnalysis: unknown } }) => ({
      id: "risk-1",
      score: data.score,
      severity: data.severity,
      confidence: data.confidence,
      aiAnalysis: data.aiAnalysis
    }));

    const result = await rescoreRisk("risk-1");

    expect(result).toEqual(
      expect.objectContaining({
        score: 2.4,
        severity: RiskSeverity.INFORMATIONAL,
        confidence: 0.18
      })
    );
  });

  it("falls back to heuristic scoring when the LLM response cannot be parsed", async () => {
    findUniqueMock.mockResolvedValue(
      createRiskItem({
        organization: {
          id: "org-1",
          industry: "FINTECH",
          size: "ENTERPRISE",
          country: "US",
          _count: {
            riskItems: 12
          }
        }
      })
    );
    generateContentMock.mockResolvedValue({
      response: {
        text: () => "not valid json"
      }
    });
    updateMock.mockImplementation(async ({ data }: { data: { score: number; severity: RiskSeverity; confidence: number; aiAnalysis: unknown } }) => ({
      id: "risk-1",
      score: data.score,
      severity: data.severity,
      confidence: data.confidence,
      aiAnalysis: data.aiAnalysis
    }));

    const result = await rescoreRisk("risk-1");

    expect(result).toEqual(
      expect.objectContaining({
        score: 6.8,
        severity: RiskSeverity.MEDIUM,
        confidence: 0.55
      })
    );
  });
});
