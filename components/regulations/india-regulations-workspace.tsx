"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileUp, Loader2, Scale, ShieldCheck } from "lucide-react";
import { useSession } from "next-auth/react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { indiaComplianceFrameworks } from "@/lib/utils/india-compliance";

type RegulationFeedItem = {
  id: string;
  title: string;
  summary: string;
  source: string;
  status: string;
  jurisdiction: string;
  category: string;
  publishedDate: string;
  effectiveDate: string;
  updatedAt: string;
  risk: {
    id: string;
    score: number;
    severity: string;
    status: string;
    title: string;
  } | null;
};

type UploadResponse = {
  regulation: RegulationFeedItem;
  riskItem: {
    id: string;
    score: number;
    severity: string;
    impactSummary: string;
    affectedDepartments: string[];
    aiAnalysis?: {
      key_requirements?: string[];
    };
  } | null;
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
  }>;
  extracted: {
    keyObligations: string[];
    regulatoryBodies: string[];
    citationSnippets: string[];
    extractionModel: string;
    storagePath: string | null;
  };
};

const INDIA_REGULATIONS_QUERY_KEY = ["india-regulations"] as const;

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

function sourceLabel(source: string) {
  if (source === "CUSTOM") {
    return "Uploaded PDF";
  }

  return source.replaceAll("_", " ");
}

async function fetchIndiaRegulations() {
  const response = await fetch("/api/regulations?page=1&limit=100&jurisdiction=India", {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("Unable to load India compliance regulations.");
  }

  const payload = (await response.json()) as {
    items: RegulationFeedItem[];
  };

  return payload.items;
}

export function IndiaRegulationsWorkspace() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: session } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [documentKind, setDocumentKind] = useState("regulation");
  const [companyContext, setCompanyContext] = useState("");
  const [latestResult, setLatestResult] = useState<UploadResponse | null>(null);

  const canAnalyze =
    session?.user?.role === "ADMIN" || session?.user?.role === "COMPLIANCE_OFFICER";

  const regulationsQuery = useQuery({
    queryKey: INDIA_REGULATIONS_QUERY_KEY,
    queryFn: fetchIndiaRegulations,
    refetchInterval: 60_000
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) {
        throw new Error("Choose a PDF before uploading.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("documentKind", documentKind);
      formData.append("companyContext", companyContext);

      const response = await fetch("/api/regulations/upload", {
        method: "POST",
        body: formData
      });

      const payload = (await response.json().catch(() => null)) as UploadResponse | { error?: string } | null;

      if (!response.ok || !payload || !("regulation" in payload)) {
        throw new Error(
          payload && "error" in payload && payload.error
            ? payload.error
            : "Upload analysis failed."
        );
      }

      return payload;
    },
    onSuccess: async (payload) => {
      setLatestResult(payload);
      setFile(null);
      await queryClient.invalidateQueries({ queryKey: INDIA_REGULATIONS_QUERY_KEY });
      toast({
        title: "India compliance analysis ready",
        description: `${payload.tasks.length} tasks generated from ${payload.regulation.title}.`
      });
    },
    onError: (error) => {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    }
  });

  const analyzeMutation = useMutation({
    mutationFn: async (regulationId: string) => {
      const response = await fetch(`/api/regulations/${regulationId}/analyze`, {
        method: "POST"
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; riskItem?: RegulationFeedItem["risk"]; tasks?: Array<{ id: string; title: string; priority: string }> }
        | null;

      if (!response.ok || !payload?.riskItem) {
        throw new Error(payload?.error ?? "Analysis failed.");
      }

      return payload;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: INDIA_REGULATIONS_QUERY_KEY });
      toast({
        title: "Risk analysis refreshed",
        description: "The India-specific compliance view has been updated."
      });
    },
    onError: (error) => {
      toast({
        variant: "destructive",
        title: "Analysis failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    }
  });

  const regulations = useMemo(() => {
    const items = regulationsQuery.data ?? [];

    return [...items].sort((left, right) => {
      const leftCustom = left.source === "CUSTOM" ? 0 : 1;
      const rightCustom = right.source === "CUSTOM" ? 0 : 1;

      if (leftCustom !== rightCustom) {
        return leftCustom - rightCustom;
      }

      const leftScore = left.risk?.score ?? -1;
      const rightScore = right.risk?.score ?? -1;

      if (leftScore !== rightScore) {
        return rightScore - leftScore;
      }

      return new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
    });
  }, [regulationsQuery.data]);

  return (
    <div className="space-y-6">
      <div className="rounded-[2rem] border bg-white/80 p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-4">
            <Badge variant="secondary" className="gap-2">
              <ShieldCheck className="h-3.5 w-3.5" />
              India-specific compliance intelligence
            </Badge>
            <div>
              <h2 className="text-3xl font-semibold">India compliance command center</h2>
              <p className="mt-2 max-w-3xl text-muted-foreground">
                Upload Indian regulations, circulars, audit findings, contracts, or internal PDFs.
                ComplianceIQ extracts the exact duties, grounds answers in the uploaded text, and
                flags high, medium, or low risk for your company.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {indiaComplianceFrameworks.map((framework) => (
                <Badge key={framework} variant="outline">
                  {framework}
                </Badge>
              ))}
            </div>
          </div>
          <div className="grid gap-3 rounded-[1.5rem] border bg-slate-50/80 p-4 text-sm text-muted-foreground lg:w-[360px]">
            <div className="flex items-start gap-3">
              <Scale className="mt-0.5 h-4 w-4 text-slate-700" />
              <p>Best for DPDP, CERT-In, RBI, SEBI, MCA, labour, payroll, vendor, and audit PDFs.</p>
            </div>
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 text-slate-700" />
              <p>Risk scoring highlights operational exposure, reporting deadlines, data handling gaps, and control drift.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <Card className="bg-white/80">
          <CardHeader>
            <CardTitle>Upload company PDF for India compliance review</CardTitle>
            <CardDescription>
              The AI reads the document, stores it as a private custom regulation, embeds it, and runs risk analysis automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">PDF document</label>
                <Input
                  accept="application/pdf"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  type="file"
                />
                <p className="text-xs text-muted-foreground">
                  Upload one PDF at a time, up to 10MB.
                </p>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Document type</label>
                <Select onValueChange={setDocumentKind} value={documentKind}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a document type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="regulation">Regulation / circular</SelectItem>
                    <SelectItem value="policy">Internal policy</SelectItem>
                    <SelectItem value="audit-report">Audit or assessment report</SelectItem>
                    <SelectItem value="vendor-contract">Vendor contract / DPA</SelectItem>
                    <SelectItem value="hr-record">HR / payroll / labour document</SelectItem>
                    <SelectItem value="security-standard">Security or incident process</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Company context for better risk scoring</label>
              <Textarea
                onChange={(event) => setCompanyContext(event.target.value)}
                placeholder="Example: We are an Indian SaaS company storing customer PII, employee payroll records, and support logs. We use cloud vendors, process customer onboarding digitally, and need incident reporting alignment."
                value={companyContext}
              />
            </div>

            <Button
              className="gap-2"
              disabled={!canAnalyze || uploadMutation.isPending}
              onClick={() => void uploadMutation.mutateAsync()}
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting and analyzing
                </>
              ) : (
                <>
                  <FileUp className="h-4 w-4" />
                  Upload PDF and analyze
                </>
              )}
            </Button>

            {latestResult ? (
              <>
                <Separator />
                <div className="space-y-4 rounded-[1.5rem] border bg-slate-50/70 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{sourceLabel(latestResult.regulation.source)}</Badge>
                    <Badge variant="outline">{latestResult.regulation.category}</Badge>
                    <Badge className={scoreTone(latestResult.riskItem?.score ?? null)} variant="outline">
                      {latestResult.riskItem ? `${latestResult.riskItem.severity} • ${latestResult.riskItem.score.toFixed(1)}` : "Awaiting score"}
                    </Badge>
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold">{latestResult.regulation.title}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">{latestResult.regulation.summary}</p>
                  </div>
                  {latestResult.riskItem ? (
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="rounded-[1.25rem] border bg-white p-4">
                        <p className="text-sm font-medium">Impact summary</p>
                        <p className="mt-2 text-sm text-muted-foreground">{latestResult.riskItem.impactSummary}</p>
                      </div>
                      <div className="rounded-[1.25rem] border bg-white p-4">
                        <p className="text-sm font-medium">Affected teams</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {latestResult.riskItem.affectedDepartments.map((department) => (
                            <Badge key={department} variant="outline">
                              {department}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {latestResult.extracted.keyObligations.length > 0 ? (
                    <div>
                      <p className="text-sm font-medium">Key obligations extracted from the PDF</p>
                      <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                        {latestResult.extracted.keyObligations.slice(0, 5).map((item) => (
                          <li key={item}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/chat?regulationId=${latestResult.regulation.id}&title=${encodeURIComponent(
                          latestResult.regulation.title
                        )}&source=${latestResult.regulation.source}`}
                      >
                        Ask AI about this document
                      </Link>
                    </Button>
                    <Badge variant="secondary">
                      {latestResult.tasks.length} task{latestResult.tasks.length === 1 ? "" : "s"} created
                    </Badge>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>

        <Card className="bg-white/80">
          <CardHeader>
            <CardTitle>India risk posture</CardTitle>
            <CardDescription>
              Uploaded and India-jurisdiction regulations, sorted with the highest risk first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {regulationsQuery.isLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="rounded-[1.25rem] border p-4">
                    <div className="h-4 w-28 animate-pulse rounded bg-muted" />
                    <div className="mt-3 h-4 w-4/5 animate-pulse rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : regulationsQuery.isError ? (
              <div className="rounded-[1.25rem] border p-4 text-sm text-muted-foreground">
                Could not load India compliance documents.
              </div>
            ) : regulations.length === 0 ? (
              <div className="rounded-[1.25rem] border p-4 text-sm text-muted-foreground">
                No India-specific regulations are stored yet. Upload a PDF to start building the workspace.
              </div>
            ) : (
              regulations.map((regulation) => {
                const analyzing = analyzeMutation.isPending && analyzeMutation.variables === regulation.id;

                return (
                  <div key={regulation.id} className="rounded-[1.25rem] border border-border/70 bg-white/75 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary">{sourceLabel(regulation.source)}</Badge>
                          <Badge variant="outline">{regulation.category}</Badge>
                          <Badge className={scoreTone(regulation.risk?.score ?? null)} variant="outline">
                            {regulation.risk ? `${regulation.risk.severity} • ${regulation.risk.score.toFixed(1)}` : "Unanalyzed"}
                          </Badge>
                        </div>
                        <p className="font-medium">{regulation.title}</p>
                        <p className="text-sm text-muted-foreground">{regulation.summary}</p>
                      </div>
                      <div className="flex flex-col gap-2">
                        <Button asChild size="sm" variant="outline">
                          <Link
                            href={`/chat?regulationId=${regulation.id}&title=${encodeURIComponent(
                              regulation.title
                            )}&source=${regulation.source}`}
                          >
                            Ask AI
                          </Link>
                        </Button>
                        <Button
                          disabled={!canAnalyze || analyzing}
                          onClick={() => void analyzeMutation.mutateAsync(regulation.id)}
                          size="sm"
                        >
                          {analyzing ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Analyzing
                            </>
                          ) : (
                            "Refresh risk"
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
