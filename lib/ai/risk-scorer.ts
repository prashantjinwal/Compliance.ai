import { GoogleGenerativeAI } from "@google/generative-ai";
import { Prisma, RiskSeverity } from "@prisma/client";

import { RISK_SCORE_UPDATED } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export type RiskScoreInput = {
  likelihood: number;
  impact: number;
};

export type RiskScoreOutput = RiskScoreInput & {
  score: number;
  severity: RiskSeverity;
};

export function scoreRisk({ likelihood, impact }: RiskScoreInput): RiskScoreOutput {
  const boundedLikelihood = Math.min(Math.max(likelihood, 1), 5);
  const boundedImpact = Math.min(Math.max(impact, 1), 5);
  const score = Number(((boundedLikelihood * boundedImpact) / 25).toFixed(2));

  let severity: RiskSeverity = RiskSeverity.LOW;

  if (score >= 0.8) {
    severity = RiskSeverity.CRITICAL;
  } else if (score >= 0.6) {
    severity = RiskSeverity.HIGH;
  } else if (score >= 0.35) {
    severity = RiskSeverity.MEDIUM;
  }

  return {
    likelihood: boundedLikelihood,
    impact: boundedImpact,
    score,
    severity
  };
}

function clampScore(score: number) {
  return Number(Math.min(Math.max(score, 1), 10).toFixed(1));
}

function clampConfidence(confidence: number) {
  return Number(Math.min(Math.max(confidence, 0), 1).toFixed(2));
}

function normalizeSeverity(severity: string): RiskSeverity {
  if (
    severity === "CRITICAL" ||
    severity === "HIGH" ||
    severity === "MEDIUM" ||
    severity === "LOW" ||
    severity === "INFORMATIONAL"
  ) {
    return severity;
  }

  return "MEDIUM";
}

function heuristicRescore(params: {
  currentScore: number;
  currentSeverity: RiskSeverity;
  size: string;
  openRiskCount: number;
}) {
  let nextScore = params.currentScore;

  if (params.size === "ENTERPRISE") {
    nextScore += 0.4;
  } else if (params.size === "STARTUP") {
    nextScore -= 0.3;
  }

  if (params.openRiskCount >= 10) {
    nextScore += 0.2;
  }

  const clampedScore = clampScore(nextScore);

  let severity: RiskSeverity = params.currentSeverity;

  if (clampedScore >= 9) {
    severity = "CRITICAL";
  } else if (clampedScore >= 7) {
    severity = "HIGH";
  } else if (clampedScore >= 5) {
    severity = "MEDIUM";
  } else if (clampedScore >= 3) {
    severity = "LOW";
  } else {
    severity = "INFORMATIONAL";
  }

  return {
    score: clampedScore,
    severity,
    confidence: 0.55,
    rationale: "Applied deterministic recalibration based on organization context."
  };
}

export async function rescoreRisk(riskItemId: string) {
  const riskItem = await prisma.riskItem.findUnique({
    where: { id: riskItemId },
    include: {
      organization: {
        select: {
          id: true,
          industry: true,
          size: true,
          country: true,
          _count: {
            select: {
              riskItems: {
                where: {
                  status: {
                    in: ["OPEN", "IN_PROGRESS", "ACCEPTED"]
                  }
                }
              }
            }
          }
        }
      },
      regulation: {
        select: {
          title: true,
          summary: true,
          source: true,
          jurisdiction: true
        }
      }
    }
  });

  if (!riskItem) {
    return null;
  }

  let rescored = heuristicRescore({
    currentScore: riskItem.score,
    currentSeverity: riskItem.severity,
    size: riskItem.organization.size,
    openRiskCount: riskItem.organization._count.riskItems
  });

  if (process.env.GEMINI_API_KEY) {
    try {
      const model = genAI.getGenerativeModel({
        model: "gemini-2.5-flash",
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: 500
        }
      });
      const prompt = `
You rescore existing compliance risks when organization context changes.
Return ONLY JSON in this shape:
{
  "risk_score": 7.1,
  "severity": "CRITICAL | HIGH | MEDIUM | LOW | INFORMATIONAL",
  "confidence": 0.82,
  "rationale": "short explanation"
}
        
Organization:
- Industry: ${riskItem.organization.industry}
- Size: ${riskItem.organization.size}
- Country: ${riskItem.organization.country}
- Open risks: ${riskItem.organization._count.riskItems}

Current risk:
- Title: ${riskItem.title}
- Impact summary: ${riskItem.impactSummary}
- Current severity: ${riskItem.severity}
- Current score: ${riskItem.score}
- Regulation: ${riskItem.regulation.title}
- Regulation summary: ${riskItem.regulation.summary}

Rescore only. Do not rewrite the full analysis.
            `.trim();
      const response = await model.generateContent(prompt);

      const text = response.response.text().trim();

      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");

      if (start !== -1 && end !== -1 && end > start) {
        const parsed = JSON.parse(text.slice(start, end + 1)) as {
          risk_score: number;
          severity: string;
          confidence: number;
          rationale: string;
        };

        rescored = {
          score: clampScore(parsed.risk_score),
          severity: normalizeSeverity(parsed.severity),
          confidence: clampConfidence(parsed.confidence),
          rationale: parsed.rationale?.trim() || rescored.rationale
        };
      }
    } catch (error) {
      console.warn("rescoreRisk fell back to heuristic scoring", {
        riskItemId,
        error
      });
    }
  }

  const updatedRiskItem = await prisma.riskItem.update({
    where: { id: riskItemId },
    data: {
      score: rescored.score,
      severity: rescored.severity,
      confidence: rescored.confidence,
      aiAnalysis: {
        ...(riskItem.aiAnalysis as Prisma.JsonObject),
        rescoring: {
          score: rescored.score,
          severity: rescored.severity,
          confidence: rescored.confidence,
          rationale: rescored.rationale,
          rescoredAt: new Date().toISOString()
        }
      } satisfies Prisma.InputJsonValue
    }
  });

  await logAction({
    organizationId: riskItem.organizationId,
    action: RISK_SCORE_UPDATED,
    entityType: "RiskItem",
    entityId: updatedRiskItem.id,
    before: {
      score: riskItem.score,
      severity: riskItem.severity,
      confidence: riskItem.confidence
    },
    after: {
      score: updatedRiskItem.score,
      severity: updatedRiskItem.severity,
      confidence: updatedRiskItem.confidence
    }
  });

  return updatedRiskItem;
}
