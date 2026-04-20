import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import { generateTasksFromRisk } from "@/lib/ai/task-generator";

async function main() {
  const organization = await prisma.organization.upsert({
    where: { slug: process.env.DEFAULT_ORGANIZATION_SLUG ?? "acme-financial" },
    update: {
      industry: "FINANCIAL_SERVICES",
      size: "SMB",
      country: "United States",
      timezone: "America/New_York",
      plan: "PRO"
    },
    create: {
      name: "Acme Financial",
      slug: process.env.DEFAULT_ORGANIZATION_SLUG ?? "acme-financial",
      industry: "FINANCIAL_SERVICES",
      size: "SMB",
      country: "United States",
      timezone: "America/New_York",
      plan: "PRO"
    }
  });

  const users = [
    {
      email: "admin@acme-financial.com",
      name: "Avery Patel",
      role: "ADMIN" as const,
      avatarUrl: "https://api.dicebear.com/9.x/initials/svg?seed=Avery"
    },
    {
      email: "compliance@acme-financial.com",
      name: "Jordan Kim",
      role: "COMPLIANCE_OFFICER" as const,
      avatarUrl: "https://api.dicebear.com/9.x/initials/svg?seed=Jordan"
    },
    {
      email: "legal@acme-financial.com",
      name: "Taylor Brooks",
      role: "LEGAL_REVIEWER" as const,
      avatarUrl: "https://api.dicebear.com/9.x/initials/svg?seed=Taylor"
    }
  ];

  const createdUsers = [];

  for (const user of users) {
    const record = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        role: user.role,
        avatarUrl: user.avatarUrl,
        image: user.avatarUrl,
        organizationId: organization.id,
        lastLoginAt: new Date()
      },
      create: {
        ...user,
        image: user.avatarUrl,
        organizationId: organization.id,
        lastLoginAt: new Date()
      }
    });

    createdUsers.push(record);
  }

  const regulations = [
    {
      externalId: "gdpr-art-30-2026",
      title: "GDPR Article 30 Recordkeeping Update",
      summary: "Clarifies documentation expectations for records of processing activities.",
      fullText:
        "Controllers and processors must maintain complete and current records of processing activities, including processor oversight and evidence retention requirements.",
      source: "GDPR" as const,
      sourceUrl: "https://gdpr.eu/article-30-records-of-processing-activities/",
      jurisdiction: "EU",
      category: "Privacy",
      effectiveDate: new Date("2026-05-01T00:00:00.000Z"),
      publishedDate: new Date("2026-04-10T00:00:00.000Z"),
      status: "ACTIVE" as const,
      industries: ["financial-services", "saas"],
      hash: "hash-gdpr-art-30-2026"
    },
    {
      externalId: "fr-ai-risk-2026-0042",
      title: "Federal Register AI Governance Bulletin",
      summary: "Introduces updated disclosure expectations for automated decision systems.",
      fullText:
        "Regulated entities should document AI-assisted decisions, maintain review checkpoints, and preserve evidence supporting oversight actions.",
      source: "FEDERAL_REGISTER" as const,
      sourceUrl: "https://federalregister.gov/ai-governance-bulletin",
      jurisdiction: "United States",
      category: "AI Governance",
      effectiveDate: new Date("2026-06-15T00:00:00.000Z"),
      publishedDate: new Date("2026-04-02T00:00:00.000Z"),
      status: "DRAFT" as const,
      industries: ["financial-services", "technology"],
      hash: "hash-fr-ai-risk-2026-0042"
    },
    {
      externalId: "sec-17a4-amendment-2026",
      title: "SEC 17a-4 Electronic Records Amendment",
      summary: "Expands evidentiary obligations for books and records retention systems.",
      fullText:
        "Broker-dealers must demonstrate immutable storage controls, retrieval workflows, and supervisory review over retained records.",
      source: "SEC" as const,
      sourceUrl: "https://sec.gov/rules/final/2026/17a-4-amendment",
      jurisdiction: "United States",
      category: "Books and Records",
      effectiveDate: new Date("2026-07-01T00:00:00.000Z"),
      publishedDate: new Date("2026-03-28T00:00:00.000Z"),
      status: "AMENDED" as const,
      industries: ["financial-services"],
      hash: "hash-sec-17a4-amendment-2026"
    },
    {
      externalId: "finra-supervision-3110-2026",
      title: "FINRA Rule 3110 Supervision Interpretation",
      summary: "Updates supervision requirements for remote compliance operations.",
      fullText:
        "Member firms should maintain updated supervisory procedures, remote inspection evidence, and escalation records for material findings.",
      source: "FINRA" as const,
      sourceUrl: "https://finra.org/rules-guidance/rulebooks/finra-rules/3110",
      jurisdiction: "United States",
      category: "Supervision",
      effectiveDate: new Date("2026-08-01T00:00:00.000Z"),
      publishedDate: new Date("2026-04-01T00:00:00.000Z"),
      status: "ACTIVE" as const,
      industries: ["financial-services"],
      hash: "hash-finra-supervision-3110-2026"
    },
    {
      externalId: "eur-lex-dora-third-party-2026",
      title: "DORA Third-Party Resilience Clarification",
      summary: "Clarifies vendor monitoring expectations under operational resilience requirements.",
      fullText:
        "Financial entities must monitor critical vendors continuously, retain evidence of due diligence, and document remediation plans for resilience gaps.",
      source: "EUR_LEX" as const,
      sourceUrl: "https://eur-lex.europa.eu/dora-third-party-resilience-2026",
      jurisdiction: "EU",
      category: "Operational Resilience",
      effectiveDate: new Date("2026-09-01T00:00:00.000Z"),
      publishedDate: new Date("2026-04-05T00:00:00.000Z"),
      status: "ACTIVE" as const,
      industries: ["financial-services", "fintech"],
      hash: "hash-eur-lex-dora-third-party-2026"
    }
  ];

  const createdRegulations = [];

  for (const regulation of regulations) {
    const record = await prisma.regulation.upsert({
      where: { externalId: regulation.externalId },
      update: {
        ...regulation,
        organizationId: null
      },
      create: {
        ...regulation,
        organizationId: null
      }
    });

    createdRegulations.push(record);
  }

  const sampleRisk =
    (await prisma.riskItem.findFirst({
      where: {
        organizationId: organization.id,
        title: "Critical vendor review evidence gap"
      }
    })) ??
    (await prisma.riskItem.create({
      data: {
        organizationId: organization.id,
        regulationId: createdRegulations[4]!.id,
        title: "Critical vendor review evidence gap",
        description: "Due diligence evidence for key service providers is incomplete across onboarding and periodic review.",
        impactSummary:
          "AI analysis suggests elevated operational resilience exposure if vendor documentation cannot support regulatory review.",
        affectedDepartments: ["Compliance", "Procurement", "Security"],
        severity: "HIGH",
        score: 8.6,
        confidence: 0.91,
        deadline: new Date("2026-05-15T00:00:00.000Z"),
        status: "OPEN",
        aiAnalysis: {
          rationale: "Missing artifacts for critical suppliers and no clear remediation owner.",
          citedRegulationIds: [createdRegulations[4]!.externalId]
        } satisfies Prisma.JsonObject
      }
    }));

  await generateTasksFromRisk(sampleRisk.id);

  await prisma.alertRule.upsert({
    where: {
      id: "11111111-1111-1111-1111-111111111111"
    },
    update: {
      isActive: true
    },
    create: {
      id: "11111111-1111-1111-1111-111111111111",
      organizationId: organization.id,
      name: "High risk escalation",
      description: "Notify compliance leadership when a new high-scoring risk is detected.",
      trigger: "RISK_SCORE_ABOVE",
      threshold: 8,
      channels: ["email", "slack"],
      isActive: true
    }
  });

  await prisma.notification.create({
    data: {
      organizationId: organization.id,
      userId: createdUsers[1]!.id,
      title: "New high-priority compliance task assigned",
      body: "Review vendor diligence evidence and upload missing artifacts before the deadline.",
      type: "TASK_DUE",
      data: {
        riskItemId: sampleRisk.id
      } satisfies Prisma.JsonObject
    }
  });

  console.log("Seed complete with 1 organization, 3 users, and 5 regulations.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
