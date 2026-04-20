import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { CHAT_QUERY_MADE, CHAT_STREAM_FAILED } from "@/lib/audit/actions";
import { logAction } from "@/lib/audit/logger";
import { buildRAGContext, retrieveRelevantChunks } from "@/lib/ai/rag";
import { prisma } from "@/lib/db/prisma";
import {
  indiaAnalysisGuidance,
  isIndiaCountry,
  isIndiaJurisdiction
} from "@/lib/utils/india-compliance";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);
const CHAT_MODEL_CANDIDATES = ["gemini-2.5-flash", "gemini-2.5-flash-lite"] as const;
type ChatModelName = (typeof CHAT_MODEL_CANDIDATES)[number];

const messageSchema = z.object({
  id: z.string().optional(),
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1)
});

const bodySchema = z.object({
  messages: z.array(messageSchema).min(1),
  organizationId: z.string().min(1),
  attachedRegulationIds: z.array(z.string().min(1)).optional()
});

function buildTextResponse(body: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function isRetryableGeminiError(error: unknown) {
  const status = typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status?: unknown }).status)
    : undefined;

  return status === 429 || status === 500 || status === 503;
}

async function generateWithGeminiModels<T>(
  operation: (modelName: ChatModelName) => Promise<T>
) {
  let lastError: unknown;

  for (const modelName of CHAT_MODEL_CANDIDATES) {
    try {
      return await operation(modelName);
    } catch (error) {
      lastError = error;

      if (!isRetryableGeminiError(error) && modelName !== CHAT_MODEL_CANDIDATES[0]) {
        break;
      }
    }
  }

  throw lastError;
}

export async function POST(request: Request) {
  const session = await auth();

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!session.user.organizationId) {
    return NextResponse.json({ error: "No organization found" }, { status: 400 });
  }

  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 });
  }

  const parsedBody = bodySchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return NextResponse.json({ error: "Invalid chat payload" }, { status: 400 });
  }

  if (parsedBody.data.organizationId !== session.user.organizationId) {
    return NextResponse.json({ error: "Organization mismatch" }, { status: 403 });
  }

  const latestUserMessage = [...parsedBody.data.messages]
    .reverse()
    .find((message) => message.role === "user");

  if (!latestUserMessage) {
    return NextResponse.json({ error: "A user message is required" }, { status: 400 });
  }

  const conversationHistory = parsedBody.data.messages.slice(
    0,
    parsedBody.data.messages.lastIndexOf(latestUserMessage)
  );
  const chatEntityId = latestUserMessage.id ?? crypto.randomUUID();
  const attachedRegulationIds = parsedBody.data.attachedRegulationIds ?? [];
  let organization = {
    id: session.user.organizationId,
    name: "Current organization",
    industry: "Unknown",
    size: "Unknown",
    country: "Unknown",
    timezone: "Unknown",
    plan: "Unknown"
  };
  let attachedRegulations: Array<{
    id: string;
    title: string;
    source: string;
    jurisdiction: string;
    effectiveDate: Date;
    summary: string;
    fullText: string;
  }> = [];
  let relevantChunks: Awaited<ReturnType<typeof retrieveRelevantChunks>> = [];
  let retrievalWarning = "";

  try {
    const [organizationRecord, attachedRegulationRecords] = await Promise.all([
      prisma.organization.findUnique({
        where: {
          id: session.user.organizationId
        },
        select: {
          id: true,
          name: true,
          industry: true,
          size: true,
          country: true,
          timezone: true,
          plan: true
        }
      }),
      attachedRegulationIds.length
        ? prisma.regulation.findMany({
            where: {
              id: {
                in: attachedRegulationIds
              },
              OR: [
                { organizationId: session.user.organizationId },
                { organizationId: null }
              ]
            },
            select: {
              id: true,
              title: true,
              source: true,
              jurisdiction: true,
              effectiveDate: true,
              summary: true,
              fullText: true
            }
          })
        : Promise.resolve([])
    ]);

    if (organizationRecord) {
      organization = {
        id: organizationRecord.id,
        name: organizationRecord.name,
        industry: organizationRecord.industry,
        size: organizationRecord.size,
        country: organizationRecord.country,
        timezone: organizationRecord.timezone,
        plan: organizationRecord.plan
      };
    }

    attachedRegulations = attachedRegulationRecords;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Organization context load failed.";

    console.error("Chat context load error:", error);

    await logAction({
      organizationId: session.user.organizationId!,
      userId: session.user.id,
      action: CHAT_STREAM_FAILED,
      entityType: "CHAT",
      entityId: chatEntityId,
      metadata: {
        stage: "context-load",
        error: message,
        attachedRegulationIds
      }
    });
  }

  try {
    relevantChunks = await retrieveRelevantChunks(latestUserMessage.content, {
      organizationId: session.user.organizationId,
      limit: 6,
      threshold: 0.7
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Regulation retrieval failed.";

    console.error("Chat retrieval error:", error);
    retrievalWarning =
      "Regulation retrieval is temporarily unavailable, so answer using any attached context and explain when grounded support is limited.";

    await logAction({
      organizationId: session.user.organizationId!,
      userId: session.user.id,
      action: CHAT_STREAM_FAILED,
      entityType: "CHAT",
      entityId: chatEntityId,
      metadata: {
        stage: "retrieval",
        error: message,
        attachedRegulationIds
      }
    });
  }

  const ragContext = buildRAGContext(relevantChunks);
  const attachedContext = attachedRegulations
    .map(
      (regulation) =>
        `ATTACHED REGULATION: ${regulation.title} (Source: ${regulation.source}, Effective: ${regulation.effectiveDate.toISOString().slice(0, 10)})\nSUMMARY: ${regulation.summary}\nEXCERPT: ${regulation.fullText.slice(0, 1800)}\n---`
    )
    .join("\n");
  const orgContext = [
    `Name: ${organization.name}`,
    `Industry: ${organization.industry}`,
    `Size: ${organization.size}`,
    `Country: ${organization.country}`,
    `Timezone: ${organization.timezone}`,
    `Plan: ${organization.plan}`
  ].join("\n");
  const sourceIds = [
    ...new Set([
      ...relevantChunks.map((chunk) => chunk.regulation.id),
      ...attachedRegulations.map((regulation) => regulation.id)
    ])
  ];
  const userMessage = latestUserMessage.content;
  const indiaFocused =
    isIndiaCountry(organization.country) ||
    attachedRegulations.some((regulation) => isIndiaJurisdiction(regulation.jurisdiction)) ||
    relevantChunks.some((chunk) => isIndiaJurisdiction(chunk.regulation.jurisdiction));
  const systemPrompt = `You are ComplianceIQ's AI assistant. Answer compliance questions accurately using only the provided regulation context. Always cite your sources inline by naming the regulation title or source. If the answer isn't in the context, say so clearly.

Organization context:
${orgContext}

REGULATION CONTEXT:
${[attachedContext, ragContext].filter(Boolean).join("\n\n") || "No regulation context was retrieved."}

${indiaFocused ? `INDIA-SPECIFIC GUIDANCE:\n${indiaAnalysisGuidance()}` : ""}

${retrievalWarning}`;
  const encoder = new TextEncoder();
  const chatHistory = conversationHistory.map((msg) => ({
    role: msg.role === "assistant" ? ("model" as const) : ("user" as const),
    parts: [{ text: msg.content }]
  }));
  let streamResult:
    | Awaited<ReturnType<import("@google/generative-ai").ChatSession["sendMessageStream"]>>
    | undefined;
  let activeModelName: ChatModelName = CHAT_MODEL_CANDIDATES[0];

  try {
    const streamSetup = await generateWithGeminiModels(async (modelName) => {
      const geminiModel = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: { maxOutputTokens: 1500, temperature: 0.3 }
      });
      const chat = geminiModel.startChat({
        history: chatHistory,
        systemInstruction: {
          role: "user",
          parts: [{ text: systemPrompt }]
        }
      });
      const result = await chat.sendMessageStream(userMessage);

      return {
        modelName,
        result
      };
    });

    activeModelName = streamSetup.modelName;
    streamResult = streamSetup.result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Chat stream setup failed.";

    console.error("Chat stream setup error:", error);

    await logAction({
      organizationId: session.user.organizationId!,
      userId: session.user.id,
      action: CHAT_STREAM_FAILED,
      entityType: "CHAT",
      entityId: chatEntityId,
      metadata: {
        stage: "stream-setup",
        error: message,
        sourceIds,
        attachedRegulationIds
      }
    });

    try {
      const fallbackResult = await generateWithGeminiModels(async (modelName) => {
        activeModelName = modelName;
        const geminiModel = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: { maxOutputTokens: 1500, temperature: 0.3 }
        });

        return geminiModel.generateContent([
          `SYSTEM INSTRUCTION:\n${systemPrompt}`,
          `USER MESSAGE:\n${userMessage}`
        ]);
      });
      const fallbackText =
        fallbackResult.response.text().trim() ||
        "I couldn't stream the answer, but here is the best grounded response I could generate.";

      await logAction({
        organizationId: session.user.organizationId!,
        userId: session.user.id,
        action: CHAT_QUERY_MADE,
        entityType: "CHAT",
        entityId: chatEntityId,
        metadata: {
          prompt: latestUserMessage.content,
          sourceIds,
          attachedRegulationIds,
          mode: "non-stream-fallback",
          model: activeModelName
        }
      });

      return buildTextResponse(
        `${fallbackText}\n\nSOURCES:${JSON.stringify(sourceIds)}`
      );
    } catch (fallbackError) {
      const fallbackMessage =
        fallbackError instanceof Error
          ? fallbackError.message
          : "Fallback generation failed.";

      console.error("Chat fallback generation error:", fallbackError);

      await logAction({
        organizationId: session.user.organizationId!,
        userId: session.user.id,
        action: CHAT_STREAM_FAILED,
        entityType: "CHAT",
        entityId: chatEntityId,
        metadata: {
          stage: "fallback-generation",
          error: fallbackMessage,
          sourceIds,
          attachedRegulationIds
        }
      });

      return buildTextResponse(
        "I couldn't access the grounded compliance context needed to answer reliably right now. Please try again in a moment after regulation retrieval is available.\n\nSOURCES:[]"
      );
    }
  }

  const readable = new ReadableStream({
    async start(controller) {
      try {
        if (!streamResult) {
          throw new Error("Gemini chat stream was not initialized.");
        }

        for await (const chunk of streamResult.stream) {
          const text = chunk.text();

          if (text) {
            controller.enqueue(encoder.encode(text));
          }
        }

        await logAction({
          organizationId: session.user.organizationId!,
          userId: session.user.id,
          action: CHAT_QUERY_MADE,
          entityType: "CHAT",
          entityId: chatEntityId,
          metadata: {
            prompt: latestUserMessage.content,
            sourceIds,
            attachedRegulationIds: attachedRegulations.map((regulation) => regulation.id),
            retrievalWarning: retrievalWarning || undefined,
            model: activeModelName
          }
        });

        controller.enqueue(
          encoder.encode(`\n\nSOURCES:${JSON.stringify(sourceIds)}`)
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Streaming response failed.";
        console.error("Gemini stream error:", error);
        controller.enqueue(
          encoder.encode(
            `\n\nI couldn't complete the response because the assistant stream failed.\n\nSOURCES:${JSON.stringify([])}`
          )
        );

        await logAction({
          organizationId: session.user.organizationId!,
          userId: session.user.id,
          action: CHAT_STREAM_FAILED,
          entityType: "CHAT",
          entityId: chatEntityId,
          metadata: {
            stage: "stream-body",
            error: message,
            sourceIds
          }
        });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
