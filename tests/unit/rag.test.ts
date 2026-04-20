import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryRawMock, embedContentMock } = vi.hoisted(() => ({
  queryRawMock: vi.fn(),
  embedContentMock: vi.fn()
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
        embedContent: embedContentMock
      };
    }
  }
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $queryRaw: queryRawMock
  }
}));

vi.mock("@langchain/textsplitters", () => ({
  RecursiveCharacterTextSplitter: class RecursiveCharacterTextSplitter {
    async splitText(text: string) {
      return text.split("||");
    }
  }
}));

import {
  buildRAGContext,
  chunkRegulationDocument,
  embedTexts,
  retrieveRelevantChunks
} from "@/lib/ai/rag";

function createRawChunk(overrides?: Record<string, unknown>) {
  return {
    id: "chunk-1",
    content: "Important regulation excerpt",
    metadata: { section: "Article 13" },
    regulationId: "reg-1",
    title: "GDPR Article 13",
    source: "GDPR",
    jurisdiction: "EU",
    effectiveDate: new Date("2025-01-01T00:00:00.000Z"),
    similarity: 0.92,
    ...overrides
  };
}

describe("retrieveRelevantChunks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embedContentMock.mockResolvedValue({
      embedding: {
        values: [0.12, 0.34, 0.56]
      }
    });
  });

  it("returns only grouped results above the requested threshold sorted by similarity descending", async () => {
    queryRawMock.mockResolvedValue([
      createRawChunk({ id: "chunk-1", regulationId: "reg-1", similarity: 0.97 }),
      createRawChunk({ id: "chunk-2", regulationId: "reg-2", title: "SEC Rule", source: "SEC", jurisdiction: "United States", similarity: 0.89 }),
      createRawChunk({ id: "chunk-3", regulationId: "reg-1", similarity: 0.88 })
    ]);

    const results = await retrieveRelevantChunks("What are my GDPR obligations?", {
      threshold: 0.7,
      limit: 5
    });

    expect(results).toHaveLength(2);
    expect(results.every((result) => result.similarity > 0.7)).toBe(true);
    expect(results.map((result) => result.similarity)).toEqual([0.97, 0.89]);
  });

  it("passes jurisdiction filters through to the pgvector query", async () => {
    queryRawMock.mockImplementation(async (sqlQuery: unknown) => {
      const serialized = JSON.stringify(sqlQuery);

      if (serialized.includes("EU")) {
        return [
          createRawChunk({ id: "eu-1", regulationId: "reg-eu", jurisdiction: "EU", similarity: 0.91 })
        ];
      }

      return [
        createRawChunk({ id: "eu-1", regulationId: "reg-eu", jurisdiction: "EU", similarity: 0.91 }),
        createRawChunk({ id: "us-1", regulationId: "reg-us", jurisdiction: "United States", similarity: 0.84 })
      ];
    });

    const results = await retrieveRelevantChunks("recent regulations", {
      jurisdictions: ["EU"],
      limit: 5
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.regulation.jurisdiction).toBe("EU");
  });

  it("returns an empty array for empty queries without calling external dependencies", async () => {
    const results = await retrieveRelevantChunks("   ", {
      limit: 5
    });

    expect(results).toEqual([]);
    expect(embedContentMock).not.toHaveBeenCalled();
    expect(queryRawMock).not.toHaveBeenCalled();
  });
});

describe("buildRAGContext", () => {
  it("respects the 8000 token context budget and prioritizes higher similarity chunks", () => {
    const longContent = "A".repeat(9000);
    const shorterContent = "B".repeat(1200);

    const context = buildRAGContext([
      {
        chunk: {
          id: "chunk-long",
          content: longContent,
          metadata: {} as Prisma.JsonValue,
          regulationId: "reg-long"
        },
        regulation: {
          id: "reg-long",
          title: "Lower priority regulation",
          source: "GDPR",
          jurisdiction: "EU",
          effectiveDate: new Date("2025-01-01T00:00:00.000Z")
        },
        similarity: 0.6
      },
      {
        chunk: {
          id: "chunk-short",
          content: shorterContent,
          metadata: {} as Prisma.JsonValue,
          regulationId: "reg-short"
        },
        regulation: {
          id: "reg-short",
          title: "Highest priority regulation",
          source: "SEC",
          jurisdiction: "United States",
          effectiveDate: new Date("2025-03-01T00:00:00.000Z")
        },
        similarity: 0.95
      }
    ]);

    expect(context).toContain("Highest priority regulation");
    expect(Math.ceil(context.length / 4)).toBeLessThanOrEqual(8000);
  });

  it("orders sections by descending similarity before formatting the context", () => {
    const context = buildRAGContext([
      {
        chunk: {
          id: "chunk-low",
          content: "Lower priority excerpt",
          metadata: {} as Prisma.JsonValue,
          regulationId: "reg-low"
        },
        regulation: {
          id: "reg-low",
          title: "Lower priority regulation",
          source: "SEC",
          jurisdiction: "United States",
          effectiveDate: new Date("2025-01-01T00:00:00.000Z")
        },
        similarity: 0.4
      },
      {
        chunk: {
          id: "chunk-high",
          content: "Higher priority excerpt",
          metadata: {} as Prisma.JsonValue,
          regulationId: "reg-high"
        },
        regulation: {
          id: "reg-high",
          title: "Higher priority regulation",
          source: "GDPR",
          jurisdiction: "EU",
          effectiveDate: new Date("2025-02-01T00:00:00.000Z")
        },
        similarity: 0.95
      }
    ]);

    expect(context.indexOf("Higher priority regulation")).toBeLessThan(
      context.indexOf("Lower priority regulation")
    );
  });
});

describe("embedding helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns an empty embedding list without calling the API when no inputs are provided", async () => {
    await expect(embedTexts([])).resolves.toEqual([]);
    expect(embedContentMock).not.toHaveBeenCalled();
  });

  it("throws when the embedding provider rejects the request", async () => {
    embedContentMock.mockRejectedValue(new Error("upstream error"));

    await expect(embedTexts(["hello"])).rejects.toThrow("upstream error");
  });

  it("chunks and normalizes regulation text", async () => {
    const chunks = await chunkRegulationDocument(
      "First section||   ||Second section"
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual(
      expect.objectContaining({
        content: "First section",
        chunkIndex: 0
      })
    );
    expect(chunks[1]).toEqual(
      expect.objectContaining({
        content: "Second section",
        chunkIndex: 2
      })
    );
  });
});
