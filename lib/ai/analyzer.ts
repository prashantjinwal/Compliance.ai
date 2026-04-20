import { GoogleGenerativeAI } from "@google/generative-ai";
import { Prisma, RiskSeverity } from "@prisma/client";

import { REGULATION_ANALYZED, RISK_CREATED } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { buildRAGContext, retrieveRelevantChunks } from "@/lib/ai/rag";
import { prisma } from "@/lib/db/prisma";
import { processAlertsForRisk } from "@/lib/jobs/alert-processor";
import {
  indiaAnalysisGuidance,
  indiaRiskDepartments,
  isIndiaCountry,
  isIndiaJurisdiction
} from "@/lib/utils/india-compliance";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const severityValues = new Set<RiskSeverity>([
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
  "INFORMATIONAL"
]);

type AnalyzerActionStep = {
  title: string;
  description: string;
  owner_role: string;
  estimated_days: number;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
};

type AnalyzerOutput = {
  impact_summary: string;
  severity: RiskSeverity;
  risk_score: number;
  confidence: number;
  affected_departments: string[];
  deadline: string | null;
  key_requirements: string[];
  action_steps: AnalyzerActionStep[];
  citation: string;
  not_applicable_reason: string | null;
};

function extractJsonPayload(raw: string) {
  const fenced = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in analyzer response.");
  }

  return fenced.slice(start, end + 1);
}

function normalizeIndustry(industry: string) {
  return industry.toLowerCase().replaceAll("_", "-");
}

function clampScore(score: number) {
  return Number(Math.min(Math.max(score, 1), 10).toFixed(1));
}

function clampConfidence(confidence: number) {
  return Number(Math.min(Math.max(confidence, 0), 1).toFixed(2));
}

function normalizeSeverity(severity: string): RiskSeverity {
  return severityValues.has(severity as RiskSeverity)
    ? (severity as RiskSeverity)
    : "MEDIUM";
}

function parseDeadline(deadline: string | null) {
  if (!deadline) {
    return null;
  }

  const parsed = new Date(deadline);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeAnalyzerOutput(output: AnalyzerOutput): AnalyzerOutput {
  return {
    impact_summary: output.impact_summary?.trim() || "Manual review required.",
    severity: normalizeSeverity(output.severity),
    risk_score: clampScore(output.risk_score),
    confidence: clampConfidence(output.confidence),
    affected_departments:
      output.affected_departments?.filter(Boolean).map((item) => item.trim()) || [
        "Compliance"
      ],
    deadline: output.deadline,
    key_requirements:
      output.key_requirements?.filter(Boolean).map((item) => item.trim()) || [],
    action_steps:
      output.action_steps?.map((step) => ({
        title: step.title?.trim() || "Manual review task",
        description: step.description?.trim() || "Review the regulation manually.",
        owner_role: step.owner_role?.trim() || "Compliance Officer",
        estimated_days: Math.max(1, Math.round(step.estimated_days || 7)),
        priority: step.priority || "MEDIUM"
      })) || [],
    citation: output.citation?.trim() || "Citation unavailable.",
    not_applicable_reason: output.not_applicable_reason?.trim() || null
  };
}

function createManualReviewOutput(params: {
  regulationTitle: string;
  summary: string;
  reason: string;
  rawResponse?: string;
}): AnalyzerOutput {
  return {
    impact_summary: `Automatic analysis could not be completed for ${params.regulationTitle}. Manual compliance review is required.`,
    severity: "MEDIUM",
    risk_score: 5,
    confidence: 0.2,
    affected_departments: ["Compliance", "Legal"],
    deadline: null,
    key_requirements: [
      "Review the regulation text manually.",
      "Validate applicability to the organization."
    ],
    action_steps: [
      {
        title: `Manually review ${params.regulationTitle}`,
        description: params.summary || params.reason,
        owner_role: "Compliance Officer",
        estimated_days: 7,
        priority: "HIGH"
      }
    ],
    citation: params.rawResponse?.slice(0, 280) || params.reason,
    not_applicable_reason: null
  };
}

async function requestAnalysisJson(systemPrompt: string, userPrompt: string) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.2,
      maxOutputTokens: 2000
    }
  });
  const fullPrompt = `${systemPrompt}

${userPrompt}

Return ONLY valid JSON matching the schema defined above. No extra text.`;
  const result = await model.generateContent(fullPrompt);
  const responseText = result.response.text();
  const raw = responseText.trim();
  const parsed = JSON.parse(extractJsonPayload(raw)) as AnalyzerOutput;

  return {
    raw,
    parsed: normalizeAnalyzerOutput(parsed)
  };
}

export async function analyzeRegulation(params: {
  regulationId: string;
  organizationId: string;
  forceReanalysis?: boolean;
  analysisContext?: string;
}) {
  const {
    regulationId,
    organizationId,
    forceReanalysis = false,
    analysisContext
  } = params;

  try {
    const regulation = await prisma.regulation.findUnique({
      where: { id: regulationId },
      select: {
        id: true,
        title: true,
        summary: true,
        fullText: true,
        source: true,
        jurisdiction: true,
        effectiveDate: true,
        publishedDate: true,
        category: true
      }
    });

    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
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
    });

    if (!regulation) {
      throw new Error(`Regulation ${regulationId} not found.`);
    }

    if (!organization) {
      throw new Error(`Organization ${organizationId} not found.`);
    }

    const existingRisk = await prisma.riskItem.findFirst({
      where: {
        regulationId,
        organizationId
      },
      include: {
        tasks: true
      }
    });

    if (existingRisk && !forceReanalysis) {
      return existingRisk;
    }

    const similarRisks = await prisma.riskItem.findMany({
      where: {
        organizationId,
        NOT: existingRisk ? { id: existingRisk.id } : undefined,
        regulation: {
          OR: [
            { category: regulation.category },
            { jurisdiction: regulation.jurisdiction }
          ]
        }
      },
      include: {
        regulation: {
          select: {
            title: true,
            category: true
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 3
    });

    const ragChunks = await retrieveRelevantChunks(
      `${regulation.title} ${regulation.summary}`,
      {
        industries: [organization.industry, normalizeIndustry(organization.industry)],
        limit: 8,
        organizationId
      }
    );

    const ragContext = buildRAGContext(ragChunks);
    const similarRiskContext =
      similarRisks.length > 0
        ? similarRisks
            .map(
              (risk, index) =>
                `${index + 1}. ${risk.title} | Severity: ${risk.severity} | Score: ${risk.score} | Related regulation: ${risk.regulation.title}`
            )
            .join("\n")
        : "No comparable risks found.";

    const existingRiskCount = organization._count.riskItems;
    const indiaFocused =
      isIndiaCountry(organization.country) || isIndiaJurisdiction(regulation.jurisdiction);
    const organizationContextBlock = [
      `- Industry: ${organization.industry}`,
      `- Company size: ${organization.size}`,
      `- Country: ${organization.country}`,
      `- Existing open risks: ${existingRiskCount}`
    ].join("\n");
    const supplementalContext = analysisContext?.trim()
      ? `\nCOMPANY-SPECIFIC CONTEXT:\n${analysisContext.trim()}`
      : "";

    const systemPrompt = `
You are ComplianceIQ's regulatory risk analysis AI. You analyze regulations 
and assess their impact on specific organizations.

ORGANIZATION CONTEXT:
${organizationContextBlock}${supplementalContext}

RECENT COMPARABLE RISKS:
${similarRiskContext}

RELATED REGULATIONS (for context):
${ragContext || "No related regulations retrieved."}

${indiaFocused ? `INDIA-SPECIFIC GUIDANCE:\n${indiaAnalysisGuidance()}` : ""}

YOUR JOB:
Analyze the provided regulation and return a JSON object with this exact structure:
{
  "impact_summary": "2-3 sentence plain-English explanation of what this means for the organization",
  "severity": "CRITICAL | HIGH | MEDIUM | LOW | INFORMATIONAL",
  "risk_score": 7.4,
  "confidence": 0.87,
  "affected_departments": ["${indiaFocused ? indiaRiskDepartments.join('", "') : 'Legal", "IT", "Finance'}"],
  "deadline": "2025-03-15" | null,
  "key_requirements": [
    "Requirement 1 the org must meet",
    "Requirement 2..."
  ],
  "action_steps": [
    {
      "title": "Conduct data mapping audit",
      "description": "Detailed description of what to do",
      "owner_role": "Data Protection Officer",
      "estimated_days": 14,
      "priority": "HIGH"
    }
  ],
  "citation": "Article 13(1) of the regulation states...",
  "not_applicable_reason": null
}

SCORING GUIDE:
9-10: Existential risk - heavy fines, license revocation, criminal liability
7-8: High risk - significant fines, major operational changes required
5-6: Medium - process changes needed, moderate compliance effort
3-4: Low - minor adjustments, documentation updates
1-2: Informational - awareness only, no action required

Return ONLY valid JSON. No markdown, no explanation outside the JSON.
`.trim();

    const userPrompt = `
REGULATION TO ANALYZE:
Title: ${regulation.title}
Source: ${regulation.source}
Jurisdiction: ${regulation.jurisdiction}
Effective Date: ${regulation.effectiveDate.toISOString()}
Published: ${regulation.publishedDate.toISOString()}

FULL TEXT:
${regulation.fullText.substring(0, 6000)}

Analyze this regulation for our ${organization.industry} organization.
`.trim();

    let analysis: { raw: string; parsed: AnalyzerOutput };

    try {
      analysis = await requestAnalysisJson(systemPrompt, userPrompt);
    } catch (error) {
      const retryPrompt = `${userPrompt}\n\nReturn only JSON, no other text.`;
      try {
        analysis = await requestAnalysisJson(systemPrompt, retryPrompt);
      } catch (retryError) {
        const reason =
          retryError instanceof Error
            ? retryError.message
            : "Analyzer retry failed.";
        const manualReviewOutput = createManualReviewOutput({
          regulationTitle: regulation.title,
          summary: regulation.summary,
          reason,
          rawResponse:
            error instanceof Error ? error.message : "Analyzer response parsing failed."
        });

        const fallbackRisk = existingRisk
          ? await prisma.riskItem.update({
              where: { id: existingRisk.id },
              data: {
                title: regulation.title,
                description: regulation.summary || regulation.fullText.slice(0, 2000),
                impactSummary: manualReviewOutput.impact_summary,
                affectedDepartments: manualReviewOutput.affected_departments,
                severity: manualReviewOutput.severity,
                score: manualReviewOutput.risk_score,
                confidence: manualReviewOutput.confidence,
                deadline: parseDeadline(manualReviewOutput.deadline),
                status: "OPEN",
                manualReview: true,
                aiAnalysis: {
                  ...manualReviewOutput,
                  parser_error: reason,
                  retry_error:
                    retryError instanceof Error ? retryError.message : "Unknown retry error",
                  rag_context: ragContext,
                  similar_risks: similarRisks.map((risk) => ({
                    id: risk.id,
                    title: risk.title,
                    severity: risk.severity,
                    score: risk.score
                  })),
                  analysis_context: analysisContext ?? null,
                  india_focused: indiaFocused
                } satisfies Prisma.InputJsonValue
              }
            })
          : await prisma.riskItem.create({
              data: {
                regulationId,
                organizationId,
                title: regulation.title,
                description: regulation.summary || regulation.fullText.slice(0, 2000),
                impactSummary: manualReviewOutput.impact_summary,
                affectedDepartments: manualReviewOutput.affected_departments,
                severity: manualReviewOutput.severity,
                score: manualReviewOutput.risk_score,
                confidence: manualReviewOutput.confidence,
                deadline: parseDeadline(manualReviewOutput.deadline),
                status: "OPEN",
                manualReview: true,
                aiAnalysis: {
                  ...manualReviewOutput,
                  parser_error: reason,
                  retry_error:
                    retryError instanceof Error ? retryError.message : "Unknown retry error",
                  rag_context: ragContext,
                  similar_risks: similarRisks.map((risk) => ({
                    id: risk.id,
                    title: risk.title,
                    severity: risk.severity,
                    score: risk.score
                  })),
                  analysis_context: analysisContext ?? null,
                  india_focused: indiaFocused
                } satisfies Prisma.InputJsonValue
              }
            });

        await logAction({
          organizationId,
          action: existingRisk ? REGULATION_ANALYZED : RISK_CREATED,
          entityType: "RiskItem",
          entityId: fallbackRisk.id,
          before: existingRisk
            ? {
                score: existingRisk.score,
                severity: existingRisk.severity,
                manualReview: existingRisk.manualReview
              }
            : undefined,
          after: {
            score: fallbackRisk.score,
            severity: fallbackRisk.severity,
            manualReview: true,
            regulationId,
            organizationId
          },
          metadata: {
            forceReanalysis,
            fallback: "manual-review"
          }
        });
        try {
          await processAlertsForRisk(fallbackRisk.id);
        } catch (alertError) {
          console.error("processAlertsForRisk failed after fallback analysis", {
            riskItemId: fallbackRisk.id,
            error: alertError
          });
        }

        return fallbackRisk;
      }
    }

    const normalized = normalizeAnalyzerOutput(analysis.parsed);
    const riskData = {
      regulationId,
      organizationId,
      title: regulation.title,
      description: regulation.summary || regulation.fullText.slice(0, 2000),
      impactSummary: normalized.impact_summary,
      affectedDepartments: normalized.affected_departments,
      severity: normalized.severity,
      score: normalized.risk_score,
      confidence: normalized.confidence,
      deadline: parseDeadline(normalized.deadline),
      status: "OPEN" as const,
      manualReview: false,
      aiAnalysis: {
        ...normalized,
            raw_response: analysis.raw,
            rag_context: ragContext,
            analysis_context: analysisContext ?? null,
            india_focused: indiaFocused,
            similar_risks: similarRisks.map((risk) => ({
              id: risk.id,
              title: risk.title,
          severity: risk.severity,
          score: risk.score
        }))
      } satisfies Prisma.InputJsonValue
    };

    const riskItem = existingRisk
      ? await prisma.riskItem.update({
          where: { id: existingRisk.id },
          data: riskData
        })
      : await prisma.riskItem.create({
          data: riskData
        });

    await logAction({
      organizationId,
      action: existingRisk ? REGULATION_ANALYZED : RISK_CREATED,
      entityType: "RiskItem",
      entityId: riskItem.id,
      before: existingRisk
        ? {
            severity: existingRisk.severity,
            score: existingRisk.score,
            confidence: existingRisk.confidence,
            manualReview: existingRisk.manualReview
          }
        : undefined,
      after: {
        severity: riskItem.severity,
        score: riskItem.score,
        confidence: riskItem.confidence,
        manualReview: riskItem.manualReview
      },
      metadata: {
        regulationId,
        forceReanalysis,
        ragChunkCount: ragChunks.length
      }
    });
    try {
      await processAlertsForRisk(riskItem.id);
    } catch (alertError) {
      console.error("processAlertsForRisk failed after analysis", {
        riskItemId: riskItem.id,
        error: alertError
      });
    }

    return riskItem;
  } catch (error) {
    console.error("analyzeRegulation failed", {
      regulationId,
      organizationId,
      error
    });

    return {
      id: `manual-review-${regulationId}-${organizationId}`,
      regulationId,
      organizationId,
      title: "Manual review required",
      description: "Analyzer could not complete the requested risk analysis.",
      impactSummary: "Manual review required because the analysis pipeline failed.",
      affectedDepartments: ["Compliance"],
      severity: "MEDIUM" as const,
      score: 5,
      confidence: 0,
      deadline: null,
      status: "OPEN" as const,
      manualReview: true,
      aiAnalysis: {
        error: error instanceof Error ? error.message : "Unknown analyzer error"
      },
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }
}
