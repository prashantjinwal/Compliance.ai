"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDashboardStats } from "@/components/dashboard/dashboard-hooks";
import {
  dashboardDepartments,
  dashboardSeverityOrder,
  type HeatmapSelection
} from "@/lib/utils/dashboard";
import { cn } from "@/lib/utils";

function heatmapTone(count: number) {
  if (count >= 5) {
    return "bg-compliance-red/85 text-white";
  }

  if (count >= 3) {
    return "bg-compliance-amber/75 text-white";
  }

  if (count >= 1) {
    return "bg-compliance-amber/15 text-compliance-amber";
  }

  return "bg-white text-muted-foreground";
}

const severityLabels: Record<(typeof dashboardSeverityOrder)[number], string> = {
  INFORMATIONAL: "Info",
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  CRITICAL: "Critical"
};

export function RiskHeatmap({
  selectedCell,
  onSelectCell
}: {
  selectedCell: HeatmapSelection;
  onSelectCell: (nextSelection: HeatmapSelection) => void;
}) {
  const { data, isLoading, isError, refetch, isRefetching } = useDashboardStats();

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Risk heatmap</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="grid grid-cols-6 gap-2">
              {Array.from({ length: 6 }).map((__, cellIndex) => (
                <div key={cellIndex} className="h-10 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Risk heatmap</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">The heatmap is unavailable right now.</p>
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

  const matrix = new Map(data.riskHeatmap.map((cell) => [`${cell.department}:${cell.severity}`, cell.count]));

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Risk heatmap</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Severity hotspots by operating department. Select a cell to focus the alert stream.
            </p>
          </div>
          {selectedCell ? (
            <Button onClick={() => onSelectCell(null)} size="sm" variant="ghost">
              Reset filter
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full bg-white px-2 py-1">0</span>
          <span className="rounded-full bg-compliance-amber/15 px-2 py-1 text-compliance-amber">1-2</span>
          <span className="rounded-full bg-compliance-amber/75 px-2 py-1 text-white">3-4</span>
          <span className="rounded-full bg-compliance-red/85 px-2 py-1 text-white">5+</span>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-0">Department</TableHead>
              {dashboardSeverityOrder.map((severity) => (
                <TableHead key={severity} className="text-center">
                  {severityLabels[severity]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {dashboardDepartments.map((department) => (
              <TableRow key={department}>
                <TableCell className="pl-0 font-medium">{department}</TableCell>
                {dashboardSeverityOrder.map((severity) => {
                  const count = matrix.get(`${department}:${severity}`) ?? 0;
                  const isSelected =
                    selectedCell?.department === department && selectedCell.severity === severity;

                  return (
                    <TableCell key={`${department}-${severity}`} className="text-center">
                      <button
                        className={cn(
                          "h-10 w-full rounded-xl border border-border/60 text-sm font-medium transition hover:scale-[1.02]",
                          heatmapTone(count),
                          isSelected && "ring-2 ring-slate-900 ring-offset-2"
                        )}
                        onClick={() =>
                          onSelectCell(
                            isSelected
                              ? null
                              : {
                                  department,
                                  severity
                                }
                          )
                        }
                        type="button"
                      >
                        {count}
                      </button>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
