import { randomUUID } from "crypto";

import { GoogleGenerativeAI } from "@google/generative-ai";
import { Prisma } from "@prisma/client";

import { chunkRegulationDocument } from "@/lib/ai/rag";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/utils/env";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

async function getEmbedding(text: string): Promise<number[]> {
  const model = genAI.getGenerativeModel({ model: env.EMBEDDING_MODEL });
  const result = await model.embedContent(text);
  return result.embedding.values.slice(0, env.EMBEDDING_DIMENSION);
}

export async function deleteRegulationEmbeddings(regulationId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.regulationChunk.deleteMany({
      where: { regulationId }
    });

    await tx.$executeRaw(
      Prisma.sql`
        UPDATE "regulations"
        SET embedding = NULL
        WHERE id = ${regulationId}::uuid
      `
    );
  });
}

export async function processRegulation(regulationId: string) {
  const regulation = await prisma.regulation.findUnique({
    where: { id: regulationId },
    select: {
      id: true,
      source: true,
      title: true,
      summary: true,
      fullText: true
    }
  });

  if (!regulation) {
    throw new Error(`Regulation ${regulationId} not found`);
  }

  const chunkedDocument = await chunkRegulationDocument(regulation.fullText);
  const preparedChunks: Array<{
    chunkId: string;
    content: string;
    chunkIndex: number;
    vectorString: string;
    metadata: string;
  }> = [];

  for (let i = 0; i < chunkedDocument.length; i++) {
    const chunk = chunkedDocument[i];

    if (!chunk) {
      continue;
    }

    const embeddingValues = await getEmbedding(chunk.content);

    preparedChunks.push({
      chunkId: randomUUID(),
      content: chunk.content,
      chunkIndex: i,
      vectorString: `[${embeddingValues.join(",")}]`,
      metadata: JSON.stringify({
        chunkIndex: i,
        totalChunks: chunkedDocument.length,
        source: regulation.source
      })
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const summaryEmbedding = await getEmbedding(
    `${regulation.title} ${regulation.summary}`
  );
  const summaryVector = `[${summaryEmbedding.join(",")}]`;

  await prisma.$transaction(async (tx) => {
    await tx.regulationChunk.deleteMany({
      where: { regulationId }
    });

    for (const chunk of preparedChunks) {
      await tx.$executeRaw`
        INSERT INTO regulation_chunks
          (id, "regulationId", content, "chunkIndex", embedding, metadata)
        VALUES (
          ${chunk.chunkId}::uuid,
          ${regulationId}::uuid,
          ${chunk.content},
          ${chunk.chunkIndex},
          ${chunk.vectorString}::vector,
          ${chunk.metadata}::jsonb
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }

    await tx.$executeRaw`
      UPDATE regulations
      SET embedding = ${summaryVector}::vector, status = ${"ACTIVE"}::"RegulationStatus"
      WHERE id = ${regulationId}::uuid
    `;
  });
}
