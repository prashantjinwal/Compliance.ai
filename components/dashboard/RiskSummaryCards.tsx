"use client";

import { AlertTriangle, BookCopy, CalendarClock, ShieldCheck } from "lucide-react";

import { useDashboardStats } from "@/components/dashboard/dashboard-hooks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function DeltaLabel({ value }: { value: number }) {
  const isPositive = value > 0;
  const isNeutral = value === 0;

  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-1 text-xs font-medium",
        isNeutral && "bg-slate-500/10 text-slate-600",
        isPositive && "bg-compliance-red/10 text-compliance-red",
        value < 0 && "bg-compliance-green/10 text-compliance-green"
      )}
    >
      {isPositive ? "+" : ""}
      {value} vs last week
    </span>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, index) => (
        <Card key={index}>
          <CardHeader className="space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-20" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-4 w-28" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function RiskSummaryCards() {
  const { data, isLoading, isError, refetch, isRefetching } = useDashboardStats();

  if (isLoading) {
    return <SummarySkeleton />;
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div>
            <p className="font-medium">Dashboard metrics are unavailable</p>
            <p className="mt-1 text-sm text-muted-foreground">
              The compliance summary could not be loaded right now.
            </p>
          </div>
          <div>
            <button
              className="text-sm font-medium text-primary"
              onClick={() => {
                void refetch();
              }}
              type="button"
            >
              {isRefetching ? "Retrying..." : "Retry"}
            </button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const cards = [
    {
      title: "Open risks",
      value: data.openRisks,
      icon: ShieldCheck,
      footer: <DeltaLabel value={data.weeklyDelta} />
    },
    {
      title: "Critical / high",
      value: data.criticalRisks,
      icon: AlertTriangle,
      valueClassName: data.criticalRisks > 0 ? "text-compliance-red" : "text-foreground",
      footer: (
        <span className="text-xs text-muted-foreground">
          Requires immediate cross-functional review
        </span>
      )
    },
    {
      title: "Due this week",
      value: data.tasksDueThisWeek,
      icon: CalendarClock,
      footer: <span className="text-xs text-muted-foreground">Action items closing in the next 7 days</span>
    },
    {
      title: "Regulations monitored",
      value: data.regulationsMonitored,
      icon: BookCopy,
      footer: <span className="text-xs text-muted-foreground">Global and organization-specific monitoring coverage</span>
    }
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {cards.map((card) => {
        const Icon = card.icon;

        return (
          <Card key={card.title} className="border-border/70 bg-white/80">
            <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
              <div>
                <p className="text-sm text-muted-foreground">{card.title}</p>
                <CardTitle className={cn("mt-2 text-3xl", card.valueClassName)}>{card.value}</CardTitle>
              </div>
              <div className="rounded-2xl bg-slate-900/5 p-3 text-slate-700">
                <Icon className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent>{card.footer}</CardContent>
          </Card>
        );
      })}
    </div>
  );
}
