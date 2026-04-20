"use client";

import { formatDistanceToNowStrict } from "date-fns";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useDashboardStats } from "@/components/dashboard/dashboard-hooks";
import type { HeatmapSelection } from "@/lib/utils/dashboard";
import { riskTone } from "@/lib/utils";

export function RecentAlertsPanel({
  filter,
  onClearFilter
}: {
  filter: HeatmapSelection;
  onClearFilter: () => void;
}) {
  const { data, isLoading, isError, refetch, isRefetching } = useDashboardStats();

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent alerts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="rounded-[1.25rem] border border-border/60 p-4">
              <div className="h-4 w-32 animate-pulse rounded bg-muted" />
              <div className="mt-3 h-3 w-full animate-pulse rounded bg-muted" />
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
          <CardTitle className="text-lg">Recent alerts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Alert data could not be loaded.</p>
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

  const alerts = data.recentAlerts.filter((alert) => {
    if (!filter) {
      return true;
    }

    return (
      alert.severity === filter.severity &&
      alert.affectedDepartments.includes(filter.department)
    );
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-lg">Recent alerts</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Fresh AI-classified risks from the latest regulation analysis runs.
          </p>
        </div>
        {filter ? (
          <Button onClick={onClearFilter} size="sm" variant="ghost">
            Clear filter
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {alerts.length === 0 ? (
          <div className="rounded-[1.25rem] border border-dashed border-border/70 bg-muted/30 p-5 text-sm text-muted-foreground">
            No risks match the selected heatmap cell.
          </div>
        ) : null}
        {alerts.map((alert) => (
          <div
            key={alert.id}
            className="rounded-[1.25rem] border border-border/70 bg-white/70 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium text-foreground">{alert.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{alert.regulationTitle}</p>
              </div>
              <Badge className={riskTone[alert.severity]} variant="outline">
                {alert.score.toFixed(1)}
              </Badge>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge className={riskTone[alert.severity]} variant="outline">
                {alert.severity}
              </Badge>
              {alert.affectedDepartments.slice(0, 2).map((department) => (
                <Badge key={department} variant="secondary">
                  {department}
                </Badge>
              ))}
              <span className="text-xs text-muted-foreground">
                Updated {formatDistanceToNowStrict(new Date(alert.updatedAt), { addSuffix: true })}
              </span>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
