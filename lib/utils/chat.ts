import type { RegulationSource } from "@prisma/client";

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  sourceIds?: string[];
  attachedRegulationId?: string | null;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatAttachment {
  id: string;
  title: string;
  source?: RegulationSource | string | null;
}

export interface RegulationCitation {
  id: string;
  title: string;
  source: RegulationSource | string;
  jurisdiction: string;
  status: string;
  summary: string;
  sourceUrl: string;
  effectiveDate: string;
  publishedDate: string;
}
