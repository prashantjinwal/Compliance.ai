import { GoogleGenerativeAI } from "@google/generative-ai";
import { Prisma, type RegulationSource } from "@prisma/client";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/utils/env";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const DEFAULT_EMBEDDING_MODEL = env.EMBEDDING_MODEL;
const DEFAULT_EMBEDDING_DIMENSION = env.EMBEDDING_DIMENSION;
const TOKEN_APPROXIMATION_DIVISOR = 4;
const MAX_CONTEXT_TOKENS = 8000;

function tokenizeQuery(query: string) {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function scoreFallbackRegulation(queryTokens: string[], regulation: {
  title: string;
  summary: string;
  fullText: string;
  source: RegulationSource;
  jurisdiction: string;
}) {
  const haystack = [
    regulation.title,
    regulation.summary,
    regulation.fullText,
    regulation.source,
    regulation.jurisdiction
  ]
    .join(" ")
    .toLowerCase();
  let score = 0;

  for (const token of queryTokens) {
    if (haystack.includes(token)) {
      score += regulation.title.toLowerCase().includes(token)
        ? 3
        : regulation.summary.toLowerCase().includes(token)
          ? 2
          : 1;
    }
  }

  const normalizedSource = regulation.source.toLowerCase().replace(/_/g, " ");

  for (const token of queryTokens) {
    if (
      normalizedSource.includes(token) ||
      (token === "gdpr" && regulation.source === "GDPR") ||
      (token === "eu" && regulation.jurisdiction.toLowerCase() === "eu")
    ) {
      score += 6;
    }
  }

  return score;
}

async function retrieveFallbackRegulations(
  query: string,
  options: {
    limit: number;
    threshold: number;
    jurisdictions?: string[];
    industries?: string[];
    organizationId?: string;
  }
): Promise<RetrievedChunk[]> {
  const queryTokens = tokenizeQuery(query);
  const where: Prisma.RegulationWhereInput = {};

  if (options.organizationId) {
    where.OR = [
      { organizationId: options.organizationId },
      { organizationId: null }
    ];
  }

  if (options.jurisdictions && options.jurisdictions.length > 0) {
    where.jurisdiction = {
      in: options.jurisdictions
    };
  }

  if (options.industries && options.industries.length > 0) {
    where.industries = {
      hasSome: options.industries
    };
  }

  const regulations = await prisma.regulation.findMany({
    where,
    orderBy: [
      { publishedDate: "desc" },
      { updatedAt: "desc" }
    ],
    take: Math.max(options.limit * 20, 100),
    select: {
      id: true,
      title: true,
      summary: true,
      fullText: true,
      source: true,
      jurisdiction: true,
      effectiveDate: true
    }
  });

  const scoredItems = regulations
    .map((regulation) => {
      const tokenScore = scoreFallbackRegulation(queryTokens, regulation);
      const similarity =
        queryTokens.length === 0
          ? 0.5
          : Math.min(0.95, tokenScore / Math.max(queryTokens.length * 2, 1));

      return {
        chunk: {
          id: `fallback-${regulation.id}`,
          content: regulation.fullText.slice(0, 1800) || regulation.summary,
          metadata: {
            strategy: "full-regulation-fallback"
          } satisfies Prisma.JsonObject,
          regulationId: regulation.id
        },
        regulation: {
          id: regulation.id,
          title: regulation.title,
          source: regulation.source,
          jurisdiction: regulation.jurisdiction,
          effectiveDate: regulation.effectiveDate
        },
        similarity
      };
    })
    .sort((left, right) => right.similarity - left.similarity);

  const filteredItems = scoredItems
    .filter((item) => item.similarity >= Math.min(options.threshold, 0.3))
    .slice(0, options.limit);

  if (filteredItems.length > 0) {
    return filteredItems;
  }

  return scoredItems
    .filter((item) => item.similarity > 0)
    .map((item) => ({
      ...item,
      similarity: Math.max(item.similarity, 0.35)
    }))
    .slice(0, options.limit);
}

export type ChunkedDocument = {
  content: string;
  chunkIndex: number;
  metadata: {
    tokenCount: number;
    charCount: number;
  };
};

export type RetrievedChunk = {
  chunk: {
    id: string;
    content: string;
    metadata: Prisma.JsonValue;
    regulationId: string;
  };
  regulation: {
    id: string;
    title: string;
    source: RegulationSource;
    jurisdiction: string;
    effectiveDate: Date;
  };
  similarity: number;
};

export type RAGContext = string;

function estimateTokens(text: string) {
  return Math.ceil(text.length / TOKEN_APPROXIMATION_DIVISOR);
}

async function embedText(text: string): Promise<number[]> {
  const embeddingModel = genAI.getGenerativeModel({
    model: DEFAULT_EMBEDDING_MODEL
  });
  const result = await embeddingModel.embedContent(text);
  return result.embedding.values.slice(0, DEFAULT_EMBEDDING_DIMENSION);
}

export async function chunkRegulationDocument(content: string): Promise<ChunkedDocument[]> {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 512,
    chunkOverlap: 50,
    separators: ["\n\n", "\n", ". ", " "],
    lengthFunction: estimateTokens
  });

  const chunks = await splitter.splitText(content);

  return chunks
    .map((chunk, index) => ({
      content: chunk.trim(),
      chunkIndex: index,
      metadata: {
        tokenCount: estimateTokens(chunk),
        charCount: chunk.length
      }
    }))
    .filter((chunk) => chunk.content.length > 0);
}

export async function embedTexts(
  inputs: string[],
  model = DEFAULT_EMBEDDING_MODEL
): Promise<number[][]> {
  if (inputs.length === 0) {
    return [];
  }

  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  const embeddingModel = genAI.getGenerativeModel({ model });
  const results = await Promise.all(
    inputs.map(async (input) => {
      const result = await embeddingModel.embedContent(input);
      return result.embedding.values.slice(0, DEFAULT_EMBEDDING_DIMENSION);
    })
  );

  return results;
}

export async function embedQuery(query: string, model = DEFAULT_EMBEDDING_MODEL) {
  const [embedding] = await embedTexts([query], model);

  if (!embedding) {
    throw new Error("No embedding returned for query.");
  }

  return embedding;
}

export async function retrieveRelevantChunks(
  query: string,
  options: {
    limit?: number;
    threshold?: number;
    jurisdictions?: string[];
    industries?: string[];
    organizationId?: string;
  } = {}
): Promise<RetrievedChunk[]> {
  if (!query.trim()) {
    return [];
  }

  const limit = options.limit ?? 5;
  const threshold = options.threshold ?? 0.75;
  const queryVector = await embedText(query);
  const vectorString = `[${queryVector.join(",")}]`;
  const jurisdictions = options.jurisdictions?.filter(Boolean) ?? [];
  const industries = options.industries?.filter(Boolean) ?? [];
  let rawResults: Array<{
    id: string;
    content: string;
    metadata: Prisma.JsonValue;
    regulationId: string;
    title: string;
    source: RegulationSource;
    jurisdiction: string;
    effectiveDate: Date;
    similarity: number;
  }> = [];

  try {
    rawResults = await prisma.$queryRaw<
      Array<{
        id: string;
        content: string;
        metadata: Prisma.JsonValue;
        regulationId: string;
        title: string;
        source: RegulationSource;
        jurisdiction: string;
        effectiveDate: Date;
        similarity: number;
      }>
    >(
      Prisma.sql`
        SELECT
          rc.id,
          rc.content,
          rc.metadata,
          rc."regulationId" AS "regulationId",
          r.title,
          r.source,
          r.jurisdiction,
          r."effectiveDate" AS "effectiveDate",
          1 - (rc.embedding <=> ${vectorString}::vector) AS similarity
        FROM "regulation_chunks" rc
        JOIN "regulations" r ON r.id = rc."regulationId"
        WHERE 1 - (rc.embedding <=> ${vectorString}::vector) > ${threshold}
        ${
          jurisdictions.length > 0
            ? Prisma.sql`AND r.jurisdiction = ANY(${jurisdictions})`
            : Prisma.empty
        }
        ${
          industries.length > 0
            ? Prisma.sql`AND r.industries && ${industries}`
            : Prisma.empty
        }
        ${
          options.organizationId
            ? Prisma.sql`AND (r."organizationId" IS NULL OR r."organizationId" = ${options.organizationId}::uuid)`
            : Prisma.empty
        }
        ORDER BY rc.embedding <=> ${vectorString}::vector
        LIMIT ${Math.max(limit * 5, limit)};
      `
    );
  } catch (error) {
    console.warn("retrieveRelevantChunks fell back to regulation-level retrieval", {
      query,
      error
    });
  }

  if (rawResults.length === 0) {
    return retrieveFallbackRegulations(query, {
      limit,
      threshold,
      jurisdictions,
      industries,
      organizationId: options.organizationId
    });
  }

  const seenRegulationIds = new Set<string>();
  const groupedResults: RetrievedChunk[] = [];

  for (const row of rawResults) {
    if (seenRegulationIds.has(row.regulationId)) {
      continue;
    }

    groupedResults.push({
      chunk: {
        id: row.id,
        content: row.content,
        metadata: row.metadata,
        regulationId: row.regulationId
      },
      regulation: {
        id: row.regulationId,
        title: row.title,
        source: row.source,
        jurisdiction: row.jurisdiction,
        effectiveDate: row.effectiveDate
      },
      similarity: row.similarity
    });

    seenRegulationIds.add(row.regulationId);

    if (groupedResults.length >= limit) {
      break;
    }
  }

  return groupedResults;
}

export function buildRAGContext(chunks: RetrievedChunk[]): RAGContext {
  const prioritized = [...chunks].sort((a, b) => b.similarity - a.similarity);
  const sections: string[] = [];
  let consumedTokens = 0;

  for (const item of prioritized) {
    const section = [
      `REGULATION: ${item.regulation.title} (Source: ${item.regulation.source}, Effective: ${item.regulation.effectiveDate.toISOString().slice(0, 10)})`,
      `EXCERPT: ${item.chunk.content}`,
      "---"
    ].join("\n");

    const sectionTokens = estimateTokens(section);

    if (consumedTokens + sectionTokens > MAX_CONTEXT_TOKENS) {
      continue;
    }

    sections.push(section);
    consumedTokens += sectionTokens;
  }

  return sections.join("\n");
}
