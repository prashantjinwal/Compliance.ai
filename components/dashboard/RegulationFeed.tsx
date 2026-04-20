"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Loader2, Sparkles } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

import {
  dashboardKeys,
  updateRegulationFeedAfterAnalyze,
  useDashboardRegulations
} from "@/components/dashboard/dashboard-hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet";
import { useToast } from "@/hooks/use-toast";
import type { RegulationFeedItem } from "@/lib/utils/dashboard";

function scoreTone(score: number | null) {
  if (score === null) {
    return "bg-slate-500/10 text-slate-600 border-slate-500/20";
  }

  if (score >= 7) {
    return "bg-compliance-red/10 text-compliance-red border-compliance-red/20";
  }

  if (score >= 4) {
    return "bg-compliance-amber/10 text-compliance-amber border-compliance-amber/20";
  }

  return "bg-compliance-green/10 text-compliance-green border-compliance-green/20";
}

function FeedSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Regulation feed</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="rounded-[1.25rem] border border-border/60 p-4">
            <div className="h-4 w-28 animate-pulse rounded bg-muted" />
            <div className="mt-3 h-4 w-4/5 animate-pulse rounded bg-muted" />
            <div className="mt-3 h-3 w-20 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function RegulationFeed() {
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedRegulation, setSelectedRegulation] = useState<RegulationFeedItem | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { toast } = useToast();

  const filters = useMemo(
    () => ({
      source: sourceFilter === "all" ? undefined : sourceFilter,
      status: statusFilter === "all" ? undefined : statusFilter
    }),
    [sourceFilter, statusFilter]
  );

  const {
    data,
    isLoading,
    isError,
    refetch,
    isRefetching,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage
  } = useDashboardRegulations(filters);

  useEffect(() => {
    const node = sentinelRef.current;

    if (!node || !hasNextPage) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          void fetchNextPage();
        }
      },
      {
        rootMargin: "200px"
      }
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage]);

  if (isLoading) {
    return <FeedSkeleton />;
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Regulation feed</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">The regulation feed could not be loaded.</p>
          <Button
            onClick={() => {
              void refetch();
            }}
            size="sm"
            variant="outline"
          >
            {isRefetching ? "Retrying..." : "Retry"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const items = data.pages.flatMap((page) => page.items);
  const canAnalyze = session?.user?.role === "COMPLIANCE_OFFICER";

  async function analyzeRegulation(regulation: RegulationFeedItem) {
    setAnalyzingId(regulation.id);

    try {
      const response = await fetch(`/api/regulations/${regulation.id}/analyze`, {
        method: "POST"
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            riskItem?: {
              id: string;
              score: number;
              severity: string;
              status: string;
              title: string;
            };
            tasks?: unknown[];
            error?: string;
          }
        | null;

      if (!response.ok || !payload?.riskItem) {
        throw new Error(payload?.error ?? "Regulation analysis failed");
      }

      updateRegulationFeedAfterAnalyze(queryClient, filters, regulation.id, payload.riskItem);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: dashboardKeys.stats }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.tasks(8) })
      ]);

      toast({
        title: "Analysis complete",
        description: `${payload.tasks?.length ?? 0} remediation tasks were generated.`
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Analysis failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    } finally {
      setAnalyzingId(null);
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="space-y-4">
          <div>
            <CardTitle className="text-lg">Regulation feed</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Newly ingested and updated regulations, refreshed every 60 seconds.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select onValueChange={setSourceFilter} value={sourceFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                <SelectItem value="FEDERAL_REGISTER">Federal Register</SelectItem>
                <SelectItem value="EUR_LEX">EUR-Lex</SelectItem>
                <SelectItem value="SEC">SEC</SelectItem>
                <SelectItem value="GDPR">GDPR</SelectItem>
                <SelectItem value="CUSTOM">Custom</SelectItem>
              </SelectContent>
            </Select>
            <Select onValueChange={setStatusFilter} value={statusFilter}>
              <SelectTrigger>
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="DRAFT">Draft</SelectItem>
                <SelectItem value="AMENDED">Amended</SelectItem>
                <SelectItem value="REPEALED">Repealed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.map((regulation) => {
            const riskScore = regulation.risk?.score ?? null;
            const isAnalyzing = analyzingId === regulation.id;

            return (
              <div
                key={regulation.id}
                className="w-full rounded-[1.25rem] border border-border/70 bg-white/75 p-4 text-left transition hover:border-slate-300 hover:bg-white"
                onClick={() => setSelectedRegulation(regulation)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedRegulation(regulation);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{regulation.source.replaceAll("_", " ")}</Badge>
                      <Badge className={scoreTone(riskScore)} variant="outline">
                        {riskScore === null ? "Unscored" : `Risk ${riskScore.toFixed(1)}`}
                      </Badge>
                    </div>
                    <p className="mt-3 font-medium text-foreground">{regulation.title}</p>
                    <p className="mt-2 text-sm text-muted-foreground">
                      Published {format(new Date(regulation.publishedDate), "MMM d, yyyy")}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/chat?regulationId=${regulation.id}&title=${encodeURIComponent(
                          regulation.title
                        )}&source=${regulation.source}`}
                        onClick={(event) => event.stopPropagation()}
                      >
                        Ask about this regulation
                      </Link>
                    </Button>
                    <Button
                      disabled={!canAnalyze || isAnalyzing}
                      onClick={(event) => {
                        event.stopPropagation();
                        void analyzeRegulation(regulation);
                      }}
                      size="sm"
                      variant={canAnalyze ? "default" : "outline"}
                    >
                      {isAnalyzing ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Analyzing
                        </>
                      ) : (
                        <>
                          <Sparkles className="mr-2 h-4 w-4" />
                          Analyze
                        </>
                      )}
                    </Button>
                  </div>
                </div>
                {isAnalyzing ? (
                  <div className="mt-4 rounded-[1rem] bg-muted/60 p-3">
                    <div className="h-3 w-40 animate-pulse rounded bg-muted-foreground/10" />
                    <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted-foreground/10" />
                  </div>
                ) : null}
              </div>
            );
          })}
          <div ref={sentinelRef} />
          {isFetchingNextPage ? (
            <div className="flex items-center justify-center py-4 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading more regulations...
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Sheet onOpenChange={(open) => !open && setSelectedRegulation(null)} open={Boolean(selectedRegulation)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {selectedRegulation ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedRegulation.title}</SheetTitle>
                <SheetDescription>
                  {selectedRegulation.source.replaceAll("_", " ")} • {selectedRegulation.jurisdiction} • Effective{" "}
                  {format(new Date(selectedRegulation.effectiveDate), "MMM d, yyyy")}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-8 space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{selectedRegulation.status}</Badge>
                  <Badge className={scoreTone(selectedRegulation.risk?.score ?? null)} variant="outline">
                    {selectedRegulation.risk ? `Risk ${selectedRegulation.risk.score.toFixed(1)}` : "Awaiting analysis"}
                  </Badge>
                </div>

                {analyzingId === selectedRegulation.id ? (
                  <div className="rounded-[1.5rem] border border-border/70 bg-muted/40 p-5">
                    <p className="font-medium">AI analysis in progress</p>
                    <div className="mt-4 space-y-3">
                      <div className="h-3 w-32 animate-pulse rounded bg-muted-foreground/10" />
                      <div className="h-3 w-full animate-pulse rounded bg-muted-foreground/10" />
                      <div className="h-3 w-4/5 animate-pulse rounded bg-muted-foreground/10" />
                    </div>
                  </div>
                ) : null}

                <section>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    Summary
                  </h3>
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-foreground/90">
                    {selectedRegulation.summary}
                  </p>
                </section>

                <section>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    Excerpt
                  </h3>
                  <p className="mt-3 whitespace-pre-line rounded-[1.25rem] border border-border/70 bg-white/80 p-4 text-sm leading-6 text-foreground/80">
                    {selectedRegulation.fullTextExcerpt}
                  </p>
                </section>

                <div className="flex flex-wrap gap-3">
                  <Button asChild variant="outline">
                    <a href={selectedRegulation.sourceUrl} rel="noreferrer" target="_blank">
                      Open source document
                    </a>
                  </Button>
                  <Button asChild variant="outline">
                    <Link
                      href={`/chat?regulationId=${selectedRegulation.id}&title=${encodeURIComponent(
                        selectedRegulation.title
                      )}&source=${selectedRegulation.source}`}
                    >
                      Ask about this regulation
                    </Link>
                  </Button>
                  <Button
                    disabled={!canAnalyze || analyzingId === selectedRegulation.id}
                    onClick={() => {
                      void analyzeRegulation(selectedRegulation);
                    }}
                  >
                    Run analysis
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
