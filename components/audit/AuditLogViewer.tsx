"use client";

import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown, ChevronRight, Download, RotateCcw } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

import { AuditDiffViewer } from "@/components/audit/AuditDiffViewer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { humanizeActionCode } from "@/lib/audit/formatters";

type AuditItem = {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    image: string | null;
  } | null;
};

type AuditResponse = {
  items: AuditItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  filters: {
    actions: string[];
    entityTypes: string[];
    users: Array<{
      id: string;
      name: string;
      email: string;
      avatarUrl: string | null;
      image: string | null;
    }>;
  };
  summary: {
    total: number;
    uniqueUsers: number;
    riskEvents: number;
    taskEvents: number;
    latestEventAt: string | null;
  };
};

function buildQueryString(params: Record<string, string | number | undefined>) {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      searchParams.set(key, String(value));
    }
  }

  return searchParams.toString();
}

async function getJson<T>(input: string) {
  const response = await fetch(input, {
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Request failed";

    throw new Error(message);
  }

  return payload as T;
}

function AuditSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index} className="bg-white/80">
            <CardHeader className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-20" />
            </CardHeader>
          </Card>
        ))}
      </div>
      <Card className="bg-white/80">
        <CardHeader>
          <Skeleton className="h-5 w-40" />
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function userInitials(name: string) {
  return name
    .split(" ")
    .map((segment) => segment[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AuditLogViewer() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [action, setAction] = useState("all");
  const [userId, setUserId] = useState("all");
  const [entityType, setEntityType] = useState("all");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const queryString = useMemo(
    () =>
      buildQueryString({
        from: from || undefined,
        to: to || undefined,
        action: action !== "all" ? action : undefined,
        userId: userId !== "all" ? userId : undefined,
        entityType: entityType !== "all" ? entityType : undefined,
        page
      }),
    [action, entityType, from, page, to, userId]
  );

  const auditQuery = useQuery({
    queryKey: ["audit", queryString],
    queryFn: () => getJson<AuditResponse>(`/api/audit?${queryString}`)
  });

  function resetFilters() {
    setFrom("");
    setTo("");
    setAction("all");
    setUserId("all");
    setEntityType("all");
    setPage(1);
    setExpandedId(null);
  }

  function exportCsv() {
    window.location.assign(`/api/audit/export?${queryString}`);
  }

  if (auditQuery.isLoading) {
    return <AuditSkeleton />;
  }

  if (auditQuery.isError || !auditQuery.data) {
    return (
      <Card className="bg-white/80">
        <CardHeader>
          <CardTitle>Audit trail</CardTitle>
          <CardDescription>The audit log could not be loaded right now.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={() => {
              void auditQuery.refetch();
            }}
            variant="outline"
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { items, pagination, filters, summary } = auditQuery.data;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="bg-white/80">
          <CardHeader>
            <CardDescription>Total events</CardDescription>
            <CardTitle className="text-3xl">{summary.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-white/80">
          <CardHeader>
            <CardDescription>Active users</CardDescription>
            <CardTitle className="text-3xl">{summary.uniqueUsers}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-white/80">
          <CardHeader>
            <CardDescription>Risk events</CardDescription>
            <CardTitle className="text-3xl">{summary.riskEvents}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="bg-white/80">
          <CardHeader>
            <CardDescription>Task events</CardDescription>
            <CardTitle className="text-3xl">{summary.taskEvents}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="bg-white/80">
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle>Audit trail</CardTitle>
              <CardDescription>
                Filter and export the last 50 events per page, with full before/after payloads on demand.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={resetFilters} variant="outline">
                <RotateCcw className="mr-2 h-4 w-4" />
                Reset
              </Button>
              <Button onClick={exportCsv} variant="outline">
                <Download className="mr-2 h-4 w-4" />
                Export CSV
              </Button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <Input
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
              type="date"
              value={from}
            />
            <Input
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
              type="date"
              value={to}
            />
            <Select
              onValueChange={(value) => {
                setAction(value);
                setPage(1);
              }}
              value={action}
            >
              <SelectTrigger>
                <SelectValue placeholder="All actions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All actions</SelectItem>
                {filters.actions.map((option) => (
                  <SelectItem key={option} value={option}>
                    {humanizeActionCode(option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              onValueChange={(value) => {
                setUserId(value);
                setPage(1);
              }}
              value={userId}
            >
              <SelectTrigger>
                <SelectValue placeholder="All users" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All users</SelectItem>
                {filters.users.map((user) => (
                  <SelectItem key={user.id} value={user.id}>
                    {user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              onValueChange={(value) => {
                setEntityType(value);
                setPage(1);
              }}
              value={entityType}
            >
              <SelectTrigger>
                <SelectValue placeholder="All entity types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All entity types</SelectItem>
                {filters.entityTypes.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[170px]">Timestamp</TableHead>
                <TableHead className="w-[220px]">User</TableHead>
                <TableHead className="w-[180px]">Action</TableHead>
                <TableHead className="w-[220px]">Entity</TableHead>
                <TableHead>Changes summary</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const isExpanded = expandedId === item.id;

                return (
                  <Fragment key={item.id}>
                    <TableRow
                      className="cursor-pointer"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    >
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                          {format(new Date(item.createdAt), "MMM d, yyyy HH:mm")}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9">
                            <AvatarImage
                              alt={item.user?.name ?? "System"}
                              src={item.user?.avatarUrl ?? item.user?.image ?? undefined}
                            />
                            <AvatarFallback>
                              {item.user ? userInitials(item.user.name) : "SY"}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium">{item.user?.name ?? "System"}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.user?.email ?? "Automated workflow"}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{humanizeActionCode(item.action)}</Badge>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{item.entityType}</p>
                        <p className="text-xs text-muted-foreground">{item.entityLabel}</p>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{item.summary}</TableCell>
                    </TableRow>

                    {isExpanded ? (
                      <TableRow>
                        <TableCell className="bg-slate-50/60" colSpan={5}>
                          <div className="space-y-4 p-2">
                            <div className="flex flex-wrap gap-2">
                              <Badge variant="secondary">Before / after diff</Badge>
                              {item.metadata ? <Badge variant="outline">Metadata included</Badge> : null}
                            </div>
                            <AuditDiffViewer after={item.after} before={item.before} />
                            {item.metadata ? (
                              <div className="rounded-[1.25rem] border border-border/70 bg-white/90 p-4">
                                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                                  Metadata
                                </p>
                                <pre className="mt-3 overflow-x-auto text-xs text-muted-foreground">
                                  {JSON.stringify(item.metadata, null, 2)}
                                </pre>
                              </div>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>

          {items.length === 0 ? (
            <div className="rounded-[1.25rem] border border-dashed border-border/80 bg-muted/20 p-8 text-center text-sm text-muted-foreground">
              No audit events matched the current filters.
            </div>
          ) : null}

          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Page {pagination.page} of {pagination.totalPages} · {pagination.total} total events
            </p>
            <div className="flex items-center gap-2">
              <Button
                disabled={pagination.page <= 1}
                onClick={() => {
                  setExpandedId(null);
                  setPage((current) => Math.max(current - 1, 1));
                }}
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => {
                  setExpandedId(null);
                  setPage((current) => current + 1);
                }}
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
