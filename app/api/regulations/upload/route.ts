import { createHash, randomUUID } from "node:crypto";

import { GoogleGenerativeAI } from "@google/generative-ai";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { analyzeRegulation } from "@/lib/ai/analyzer";
import { generateTasksFromRisk } from "@/lib/ai/task-generator";
import { withPermission } from "@/lib/auth/permissions";
import { logAction } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/prisma";
import { processRegulation } from "@/lib/jobs/embedder";
import { supabaseServerClient } from "@/lib/utils/supabase";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const PDF_MODEL_CANDIDATES = ["gemini-2.5-flash", "gemini-2.5-flash-lite"] as const;

type ExtractedPdfPayload = {
  title: string;
  summary: string;
  full_text: string;
  category: string;
  jurisdiction: string | null;
  effective_date: string | null;
  published_date: string | null;
  industries: string[];
  regulatory_bodies: string[];
  key_obligations: string[];
  citation_snippets: string[];
};

function extractJsonPayload(raw: string) {
  const fenced = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON object found in PDF extraction response.");
  }

  return fenced.slice(start, end + 1);
}

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
}

function parseOptionalDate(value: string | null | undefined, fallback: Date) {
  if (!value) {
    return fallback;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function normalizeIndustries(industry: string, extractedIndustries: string[]) {
  return Array.from(
    new Set(
      [industry, industry.toLowerCase().replaceAll("_", "-"), "india", ...extractedIndustries]
        .map((value) => value.trim())
        .filter(Boolean)
    )
  );
}

async function extractRegulationFromPdf(params: {
  bytes: Buffer;
  fileName: string;
  organization: {
    name: string;
    industry: string;
    country: string;
  };
  companyContext: string;
  documentKind: string;
}) {
  let lastError: unknown;

  for (const modelName of PDF_MODEL_CANDIDATES) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 4000
        }
      });

      const prompt = `
You are ComplianceIQ's India compliance document intake AI.

The uploaded file is a company-provided PDF. Extract structured information so the platform can analyze India-specific compliance risk.

ORGANIZATION:
- Name: ${params.organization.name}
- Industry: ${params.organization.industry}
- Country: ${params.organization.country}

DOCUMENT TYPE HINT:
${params.documentKind || "Not provided"}

COMPANY CONTEXT:
${params.companyContext || "Not provided"}

Return valid JSON only with this exact schema:
{
  "title": "best title for the uploaded document",
  "summary": "2-4 sentence summary focused on obligations and operational impact",
  "full_text": "verbatim or near-verbatim extracted text focused on operative clauses, obligations, deadlines, penalties, reporting timelines, records, security, vendor duties, and data handling requirements. Keep the most relevant text if the document is long.",
  "category": "document category such as DPDP, RBI, SEBI, CERT-In, HR policy, vendor agreement, audit report, tax, payroll, finance, internal policy",
  "jurisdiction": "India unless the document clearly says otherwise",
  "effective_date": "ISO date or null",
  "published_date": "ISO date or null",
  "industries": ["industry tags"],
  "regulatory_bodies": ["authority or issuer names"],
  "key_obligations": ["exact duties or expected controls"],
  "citation_snippets": ["short exact clauses or lines from the document"]
}

Prefer Indian regulatory framing. If this is an internal document, keep jurisdiction as India unless explicitly different.
`.trim();

      const result = await model.generateContent([
        {
          inlineData: {
            data: params.bytes.toString("base64"),
            mimeType: "application/pdf"
          }
        },
        {
          text: prompt
        }
      ]);

      const responseText = result.response.text().trim();
      const parsed = JSON.parse(extractJsonPayload(responseText)) as ExtractedPdfPayload;

      return {
        parsed,
        modelName
      };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

export const POST = withPermission("regulations:analyze", async (request, session) => {
  if (!session.user.organizationId) {
    return NextResponse.json({ error: "User is not associated with an organization" }, { status: 400 });
  }

  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const companyContext = String(formData.get("companyContext") ?? "").trim();
  const documentKind = String(formData.get("documentKind") ?? "").trim();

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "PDF file is required" }, { status: 400 });
  }

  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "Only PDF uploads are supported" }, { status: 400 });
  }

  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "PDF must be 10MB or smaller" }, { status: 400 });
  }

  const organization = await prisma.organization.findUnique({
    where: { id: session.user.organizationId },
    select: {
      id: true,
      name: true,
      industry: true,
      country: true
    }
  });

  if (!organization) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const externalId = `custom:${organization.id}:${fileHash}`;
  const uploadedAt = new Date();
  const objectPath = `organizations/${organization.id}/india-compliance/${uploadedAt.toISOString().slice(0, 10)}/${randomUUID()}-${sanitizeFileName(file.name)}`;
  let sourceUrl = `uploaded-file://${file.name}`;
  let storagePath: string | null = null;

  try {
    const supabase = supabaseServerClient();
    const uploadResult = await supabase.storage
      .from(process.env.SUPABASE_STORAGE_BUCKET ?? "compliance-documents")
      .upload(objectPath, bytes, {
        contentType: "application/pdf",
        upsert: true
      });

    if (!uploadResult.error) {
      storagePath = uploadResult.data.path;
      sourceUrl = `supabase://${process.env.SUPABASE_STORAGE_BUCKET ?? "compliance-documents"}/${uploadResult.data.path}`;
    }
  } catch (error) {
    console.error("PDF upload storage warning:", error);
  }

  let extracted: ExtractedPdfPayload;
  let extractionModel: string = PDF_MODEL_CANDIDATES[0];

  try {
    const result = await extractRegulationFromPdf({
      bytes,
      fileName: file.name,
      organization,
      companyContext,
      documentKind
    });

    extracted = result.parsed;
    extractionModel = result.modelName;
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "PDF extraction failed"
      },
      { status: 502 }
    );
  }

  const publishedDate = parseOptionalDate(extracted.published_date, uploadedAt);
  const effectiveDate = parseOptionalDate(extracted.effective_date, publishedDate);

  const regulation = await prisma.regulation.upsert({
    where: { externalId },
    update: {
      title: extracted.title?.trim() || file.name.replace(/\.pdf$/i, ""),
      summary:
        extracted.summary?.trim() ||
        extracted.key_obligations.join(" ") ||
        `Uploaded India compliance document: ${file.name}`,
      fullText:
        extracted.full_text?.trim() ||
        extracted.citation_snippets.join("\n") ||
        extracted.summary?.trim() ||
        file.name,
      source: "CUSTOM",
      sourceUrl,
      jurisdiction: extracted.jurisdiction?.trim() || "India",
      category: extracted.category?.trim() || documentKind || "India compliance document",
      effectiveDate,
      publishedDate,
      status: "ACTIVE",
      industries: normalizeIndustries(organization.industry, extracted.industries ?? []),
      organizationId: organization.id,
      hash: fileHash
    },
    create: {
      externalId,
      title: extracted.title?.trim() || file.name.replace(/\.pdf$/i, ""),
      summary:
        extracted.summary?.trim() ||
        extracted.key_obligations.join(" ") ||
        `Uploaded India compliance document: ${file.name}`,
      fullText:
        extracted.full_text?.trim() ||
        extracted.citation_snippets.join("\n") ||
        extracted.summary?.trim() ||
        file.name,
      source: "CUSTOM",
      sourceUrl,
      jurisdiction: extracted.jurisdiction?.trim() || "India",
      category: extracted.category?.trim() || documentKind || "India compliance document",
      effectiveDate,
      publishedDate,
      status: "ACTIVE",
      industries: normalizeIndustries(organization.industry, extracted.industries ?? []),
      organizationId: organization.id,
      hash: fileHash
    }
  });

  await processRegulation(regulation.id);

  const analysisContext = [
    companyContext ? `Company context:\n${companyContext}` : null,
    extracted.key_obligations?.length
      ? `Key obligations extracted from the PDF:\n- ${extracted.key_obligations.join("\n- ")}`
      : null,
    extracted.regulatory_bodies?.length
      ? `Regulatory bodies or issuers referenced:\n- ${extracted.regulatory_bodies.join("\n- ")}`
      : null
  ]
    .filter(Boolean)
    .join("\n\n");

  const riskItem = await analyzeRegulation({
    regulationId: regulation.id,
    organizationId: organization.id,
    forceReanalysis: true,
    analysisContext
  });

  const tasks = riskItem ? await generateTasksFromRisk(riskItem.id) : [];

  await prisma.notification.create({
    data: {
      organizationId: organization.id,
      userId: session.user.id,
      title: "India compliance PDF analyzed",
      body: `${riskItem?.severity ?? "MEDIUM"} risk analysis completed for ${regulation.title}.`,
      type: "REG_UPDATE",
      data: {
        regulationId: regulation.id,
        riskItemId: riskItem?.id ?? null,
        taskCount: tasks.length,
        storagePath,
        href: `/regulations?regulationId=${regulation.id}`
      } satisfies Prisma.InputJsonValue
    }
  });

  await logAction({
    organizationId: organization.id,
    userId: session.user.id,
    action: "REGULATION_UPLOADED",
    entityType: "Regulation",
    entityId: regulation.id,
    after: {
      title: regulation.title,
      jurisdiction: regulation.jurisdiction,
      category: regulation.category,
      source: regulation.source
    },
    metadata: {
      fileName: file.name,
      fileSize: file.size,
      storagePath,
      extractionModel,
      documentKind: documentKind || null
    }
  });

  return NextResponse.json({
    regulation,
    riskItem,
    tasks,
    extracted: {
      keyObligations: extracted.key_obligations,
      regulatoryBodies: extracted.regulatory_bodies,
      citationSnippets: extracted.citation_snippets,
      extractionModel,
      storagePath
    }
  });
});
