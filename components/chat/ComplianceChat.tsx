"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import {
  Download,
  FileSearch,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Send,
  Sparkles,
  X
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useSession } from "next-auth/react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type {
  ChatAttachment,
  ChatMessage,
  ChatThread,
  RegulationCitation
} from "@/lib/utils/chat";

const starterPrompts = [
  "What are my GDPR obligations for user data?",
  "Summarize new financial regulations from this week",
  "What tasks should I prioritize this month?",
  "Are there any conflicts between these regulations?"
] as const;

const e2eChatBypassEnabled = process.env.NEXT_PUBLIC_E2E_AUTH_BYPASS === "true";

function createMessage(role: ChatMessage["role"], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString()
  };
}

function createThread(title = "New chat"): ChatThread {
  const timestamp = new Date().toISOString();

  return {
    id: crypto.randomUUID(),
    title,
    messages: [],
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function getThreadTitle(messages: ChatMessage[]) {
  const firstUserMessage = messages.find((message) => message.role === "user");

  if (!firstUserMessage) {
    return "New chat";
  }

  return firstUserMessage.content.slice(0, 48) || "New chat";
}

function parseStreamPayload(raw: string) {
  const marker = "\n\nSOURCES:";
  const markerIndex = raw.lastIndexOf(marker);

  if (markerIndex === -1) {
    return {
      content: raw,
      sourceIds: null as string[] | null
    };
  }

  const content = raw.slice(0, markerIndex);
  const rawSources = raw.slice(markerIndex + marker.length).trim();

  try {
    const parsed = JSON.parse(rawSources) as string[];

    return {
      content,
      sourceIds: Array.isArray(parsed) ? parsed : []
    };
  } catch {
    return {
      content: raw,
      sourceIds: null as string[] | null
    };
  }
}

function formatCitationLabel(citation: RegulationCitation) {
  return `[${citation.source}] ${citation.title}`;
}

export function ComplianceChat({
  initialAttachment
}: {
  initialAttachment?: ChatAttachment | null;
}) {
  const initialThreadRef = useRef<ChatThread>(createThread());
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const { data: session } = useSession();
  const { toast } = useToast();
  const [threads, setThreads] = useState<ChatThread[]>([initialThreadRef.current]);
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreadRef.current.id);
  const [inputValue, setInputValue] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [attachedRegulation, setAttachedRegulation] = useState<ChatAttachment | null>(
    initialAttachment ?? null
  );
  const [citationMap, setCitationMap] = useState<Record<string, RegulationCitation>>({});
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null);

  useEffect(() => {
    setAttachedRegulation(initialAttachment ?? null);
  }, [initialAttachment]);

  const activeThread =
    threads.find((thread) => thread.id === activeThreadId) ??
    threads[0] ??
    initialThreadRef.current;

  function updateActiveThread(updater: (thread: ChatThread) => ChatThread) {
    setThreads((currentThreads) =>
      currentThreads.map((thread) =>
        thread.id === activeThread.id ? updater(thread) : thread
      )
    );
  }

  function createNewChat() {
    const nextThread = createThread();
    setThreads((currentThreads) => [nextThread, ...currentThreads]);
    setActiveThreadId(nextThread.id);
    setInputValue("");
    setIsStreaming(false);
  }

  async function ensureCitations(sourceIds: string[]) {
    const missingIds = sourceIds.filter((id) => !citationMap[id]);

    if (missingIds.length === 0) {
      return;
    }

    const response = await fetch(`/api/regulations?ids=${missingIds.join(",")}`);
    const payload = (await response.json()) as {
      items?: RegulationCitation[];
      error?: string;
    };

    if (!response.ok || !payload.items) {
      throw new Error(payload.error ?? "Citation details could not be loaded.");
    }

    setCitationMap((current) => {
      const next = { ...current };

      for (const citation of payload.items ?? []) {
        next[citation.id] = citation;
      }

      return next;
    });
  }

  async function submitMessage(prompt: string) {
    const trimmedPrompt = prompt.trim();
    const organizationId = session?.user?.organizationId ?? (e2eChatBypassEnabled ? "org-1" : null);

    if (!trimmedPrompt || isStreaming) {
      return;
    }

    if (!organizationId) {
      toast({
        variant: "destructive",
        title: "Organization unavailable",
        description: "Refresh the page and try again."
      });
      return;
    }

    const userMessage = createMessage("user", trimmedPrompt);
    const assistantMessage = createMessage("assistant", "");
    const nextTitle = activeThread.messages.length === 0 ? trimmedPrompt : activeThread.title;
    const baseMessages = [...activeThread.messages, userMessage];

    updateActiveThread((thread) => ({
      ...thread,
      title: activeThread.messages.length === 0 ? getThreadTitle([userMessage]) : thread.title,
      messages: [...thread.messages, userMessage, assistantMessage],
      updatedAt: new Date().toISOString()
    }));

    setInputValue("");
    setIsStreaming(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          organizationId,
          messages: baseMessages.map((message) => ({
            id: message.id,
            role: message.role,
            content: message.content
          })),
          attachedRegulationIds: attachedRegulation ? [attachedRegulation.id] : []
        })
      });

      if (!response.ok || !response.body) {
        const errorPayload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(errorPayload?.error ?? "Chat request failed.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let rawResponse = "";
      let sources: string[] = [];

      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        rawResponse += decoder.decode(value, { stream: true });
        const parsed = parseStreamPayload(rawResponse);

        updateActiveThread((thread) => ({
          ...thread,
          title: nextTitle,
          updatedAt: new Date().toISOString(),
          messages: thread.messages.map((message) =>
            message.id === assistantMessage.id
              ? {
                  ...message,
                  content: parsed.content
                }
              : message
          )
        }));

        if (parsed.sourceIds) {
          sources = parsed.sourceIds;
        }
      }

      const finalParsed = parseStreamPayload(rawResponse);
      const finalSourceIds = finalParsed.sourceIds ?? sources;

      updateActiveThread((thread) => ({
        ...thread,
        title: nextTitle,
        updatedAt: new Date().toISOString(),
        messages: thread.messages.map((message) =>
          message.id === assistantMessage.id
            ? {
                ...message,
                content: finalParsed.content.trim(),
                sourceIds: finalSourceIds
              }
            : message
        )
      }));

      if (finalSourceIds.length > 0) {
        await ensureCitations(finalSourceIds);
      }

      setAttachedRegulation(null);
    } catch (error) {
      updateActiveThread((thread) => ({
        ...thread,
        title: nextTitle,
        updatedAt: new Date().toISOString(),
        messages: thread.messages.map((message) =>
          message.id === assistantMessage.id
            ? {
                ...message,
                content:
                  "I couldn't complete that compliance answer. Please try again in a moment.",
                sourceIds: []
              }
            : message
        )
      }));

      toast({
        variant: "destructive",
        title: "Chat request failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    } finally {
      setIsStreaming(false);
    }
  }

  async function exportConversation() {
    if (activeThread.messages.length === 0) {
      return;
    }

    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const maxWidth = pageWidth - 24;
    let cursorY = 18;

    pdf.setFontSize(16);
    pdf.text(activeThread.title, 12, cursorY);
    cursorY += 10;
    pdf.setFontSize(10);

    for (const message of activeThread.messages) {
      const prefix = message.role === "user" ? "User" : "ComplianceIQ";
      const lines = pdf.splitTextToSize(`${prefix}: ${message.content}`, maxWidth);

      if (cursorY + lines.length * 6 > pageHeight - 16) {
        pdf.addPage();
        cursorY = 18;
      }

      pdf.text(lines, 12, cursorY);
      cursorY += lines.length * 6 + 4;

      if (message.sourceIds?.length) {
        const citationLines = pdf.splitTextToSize(
          `Sources: ${message.sourceIds
            .map((id) => citationMap[id]?.title ?? id)
            .join(", ")}`,
          maxWidth
        );

        if (cursorY + citationLines.length * 6 > pageHeight - 16) {
          pdf.addPage();
          cursorY = 18;
        }

        pdf.text(citationLines, 12, cursorY);
        cursorY += citationLines.length * 6 + 4;
      }
    }

    pdf.save(`${activeThread.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "chat"}.pdf`);
  }

  return (
    <div className="flex min-h-[calc(100vh-10rem)] overflow-hidden rounded-[2rem] border bg-white/70 shadow-sm backdrop-blur lg:h-[calc(100vh-10rem)]">
      <aside className="hidden w-[25%] min-w-[260px] shrink-0 border-r bg-slate-950/[0.03] lg:flex lg:flex-col">
        <div className="border-b p-5">
          <Button className="w-full justify-start gap-2" onClick={createNewChat}>
            <MessageSquarePlus className="h-4 w-4" />
            New chat
          </Button>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {threads.map((thread) => (
            <button
              key={thread.id}
              className={cn(
                "w-full rounded-[1.25rem] border p-4 text-left transition",
                thread.id === activeThread.id
                  ? "border-slate-900 bg-white shadow-sm"
                  : "border-transparent bg-white/60 hover:border-border hover:bg-white"
              )}
              onClick={() => setActiveThreadId(thread.id)}
              type="button"
            >
              <p className="truncate font-medium text-foreground">{thread.title}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {thread.messages.length === 0
                  ? "No messages yet"
                  : `${thread.messages.length} messages`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Updated {formatDistanceToNow(new Date(thread.updatedAt), { addSuffix: true })}
              </p>
            </button>
          ))}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 lg:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-sm uppercase tracking-[0.24em] text-muted-foreground">
              AI Compliance Assistant
            </p>
            <h2 className="mt-1 max-w-full break-words text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">
              {activeThread.title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button onClick={createNewChat} size="sm" variant="outline" className="lg:hidden">
              New chat
            </Button>
            <Button
              disabled={activeThread.messages.length === 0}
              onClick={() => {
                void exportConversation();
              }}
              size="sm"
              variant="outline"
            >
              <Download className="mr-2 h-4 w-4" />
              Export chat
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 lg:px-6">
          <div className="mx-auto flex h-full w-full max-w-5xl flex-col gap-6">
            {attachedRegulation ? (
              <Card className="border-cyan-200 bg-cyan-50/80 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-2xl bg-cyan-600/10 p-2 text-cyan-700">
                      <Paperclip className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-medium">Attached regulation context</p>
                      <p className="text-sm text-muted-foreground">{attachedRegulation.title}</p>
                    </div>
                  </div>
                  <button
                    className="rounded-full p-1 text-muted-foreground transition hover:bg-white hover:text-foreground"
                    onClick={() => setAttachedRegulation(null)}
                    type="button"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            ) : null}

            {activeThread.messages.length === 0 ? (
              <div className="flex flex-1 flex-col justify-center gap-8">
                <div className="max-w-3xl">
                  <Badge variant="secondary" className="gap-2">
                    <Sparkles className="h-3.5 w-3.5" />
                    Grounded in live regulations
                  </Badge>
                  <h3 className="mt-4 text-3xl font-semibold tracking-tight">
                    Ask ComplianceIQ anything about your regulatory posture.
                  </h3>
                  <p className="mt-3 text-base text-muted-foreground">
                    Answers are grounded in retrieved regulation excerpts, and every response includes source
                    citations you can open directly.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      className="rounded-[1.5rem] border bg-white/80 p-5 text-left transition hover:border-slate-300 hover:bg-white"
                      onClick={() => {
                        void submitMessage(prompt);
                      }}
                      type="button"
                    >
                      <p className="font-medium">{prompt}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {activeThread.messages.map((message) => {
                  const isAssistant = message.role === "assistant";

                  return (
                    <div
                      key={message.id}
                      className={cn(
                        "flex min-w-0",
                        isAssistant ? "justify-start" : "justify-end"
                      )}
                    >
                      <div
                        className={cn(
                          "min-w-0 max-w-[90%] rounded-[1.75rem] px-5 py-4 shadow-sm md:max-w-[80%]",
                          isAssistant
                            ? "border bg-white text-foreground"
                            : "bg-slate-900 text-white"
                        )}
                      >
                        {isAssistant ? (
                          <div className="prose prose-sm max-w-none break-words prose-headings:mt-0 prose-p:my-2 prose-ul:my-2 [overflow-wrap:anywhere]">
                            <ReactMarkdown>{message.content}</ReactMarkdown>
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">
                            {message.content}
                          </p>
                        )}

                        {isAssistant && message.sourceIds && message.sourceIds.length > 0 ? (
                          <div className="mt-4 space-y-2">
                            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                              Sources used
                            </p>
                            <div className="flex flex-wrap gap-2 overflow-hidden">
                              {message.sourceIds.map((sourceId) => {
                                const citation = citationMap[sourceId];

                                return (
                                  <button
                                    key={sourceId}
                                    className="max-w-full rounded-full border border-border/70 bg-slate-900/5 px-3 py-1 text-left text-xs font-medium whitespace-normal break-words transition hover:bg-slate-900/10 [overflow-wrap:anywhere]"
                                    onClick={() => setSelectedCitationId(sourceId)}
                                    type="button"
                                  >
                                    {citation ? formatCitationLabel(citation) : sourceId}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}

                {isStreaming ? (
                  <div className="flex justify-start">
                    <div className="rounded-[1.5rem] border bg-white px-4 py-3 text-sm text-muted-foreground shadow-sm">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        ComplianceIQ is thinking...
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        <div className="border-t px-4 py-4 lg:px-6">
          <div className="mx-auto max-w-5xl space-y-3">
            <Textarea
              className="min-h-[120px] resize-none"
              ref={composerRef}
              onChange={(event) => setInputValue(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  void submitMessage(inputValue || composerRef.current?.value || "");
                }
              }}
              placeholder="Ask about compliance obligations, conflicting regulations, or what to do next..."
              value={inputValue}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Ctrl+Enter to send</span>
                {attachedRegulation ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-1 text-cyan-700">
                    <FileSearch className="h-3 w-3" />
                    Asking about {attachedRegulation.title}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="ghost">
                  <Link href="/regulations">Browse regulations</Link>
                </Button>
                <Button
                  disabled={isStreaming}
                  onClick={() => {
                    void submitMessage(inputValue || composerRef.current?.value || "");
                  }}
                >
                  {isStreaming ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="mr-2 h-4 w-4" />
                  )}
                  Send
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Sheet
        onOpenChange={(open) => {
          if (!open) {
            setSelectedCitationId(null);
          }
        }}
        open={Boolean(selectedCitationId)}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {selectedCitationId && citationMap[selectedCitationId] ? (
            <>
              <SheetHeader>
                <SheetTitle>{citationMap[selectedCitationId].title}</SheetTitle>
                <SheetDescription>
                  {citationMap[selectedCitationId].source} • {citationMap[selectedCitationId].jurisdiction}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-8 space-y-5">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">{citationMap[selectedCitationId].status}</Badge>
                  <Badge variant="outline">
                    Effective {new Date(citationMap[selectedCitationId].effectiveDate).toLocaleDateString()}
                  </Badge>
                </div>
                <section>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    Summary
                  </h3>
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-foreground/90">
                    {citationMap[selectedCitationId].summary}
                  </p>
                </section>
                <div className="flex flex-wrap gap-3">
                  <Button asChild variant="outline">
                    <a href={citationMap[selectedCitationId].sourceUrl} rel="noreferrer" target="_blank">
                      Open source document
                    </a>
                  </Button>
                  <Button asChild>
                    <Link
                      href={`/chat?regulationId=${citationMap[selectedCitationId].id}&title=${encodeURIComponent(
                        citationMap[selectedCitationId].title
                      )}&source=${citationMap[selectedCitationId].source}`}
                    >
                      Ask about this regulation
                    </Link>
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
