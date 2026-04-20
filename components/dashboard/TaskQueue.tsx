"use client";

import Link from "next/link";
import { format, isPast, isThisWeek } from "date-fns";

import { useTaskQueue, useTaskStatusMutation } from "@/components/dashboard/dashboard-hooks";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const priorityStyles: Record<string, string> = {
  URGENT: "bg-compliance-red/10 text-compliance-red border-compliance-red/20",
  HIGH: "bg-orange-500/10 text-orange-700 border-orange-500/20",
  MEDIUM: "bg-compliance-amber/10 text-compliance-amber border-compliance-amber/20",
  LOW: "bg-compliance-green/10 text-compliance-green border-compliance-green/20"
};

const taskStatuses = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELLED"] as const;

export function TaskQueue() {
  const { data, isLoading, isError, refetch, isRefetching } = useTaskQueue();
  const statusMutation = useTaskStatusMutation();
  const { toast } = useToast();

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Task queue</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="rounded-[1.25rem] border border-border/60 p-4">
              <div className="h-4 w-40 animate-pulse rounded bg-muted" />
              <div className="mt-3 h-3 w-24 animate-pulse rounded bg-muted" />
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
          <CardTitle className="text-lg">Task queue</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Task data could not be loaded.</p>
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

  const upcomingDeadlines = data.items
    .filter((task) => task.dueDate)
    .sort((left, right) => new Date(left.dueDate ?? 0).getTime() - new Date(right.dueDate ?? 0).getTime())
    .slice(0, 3);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-lg">Task queue</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Live remediation workload, sorted by urgency and deadline pressure.
          </p>
        </div>
        <Button asChild size="sm" variant="ghost">
          <Link href="/tasks">View all</Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          {data.items.length === 0 ? (
            <div className="rounded-[1.25rem] border border-dashed border-border/70 bg-muted/30 p-5 text-sm text-muted-foreground">
              No active tasks are in the queue right now.
            </div>
          ) : null}
          {data.items.map((task) => {
            const dueDate = task.dueDate ? new Date(task.dueDate) : null;
            const overdue = dueDate ? isPast(dueDate) && task.status !== "DONE" : false;
            const initials = task.assignee?.name
              .split(" ")
              .map((segment) => segment[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={task.id}
                className="rounded-[1.25rem] border border-border/70 bg-white/75 p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{task.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{task.riskItem.title}</p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="outline">
                        {task.status.replaceAll("_", " ")}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {taskStatuses.map((status) => (
                        <DropdownMenuItem
                          key={status}
                          onClick={() => {
                            statusMutation.mutate(
                              { taskId: task.id, status },
                              {
                                onError: (error) => {
                                  toast({
                                    variant: "destructive",
                                    title: "Status update failed",
                                    description: error instanceof Error ? error.message : "Please try again."
                                  });
                                }
                              }
                            );
                          }}
                        >
                          {status.replaceAll("_", " ")}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Badge className={priorityStyles[task.priority] ?? priorityStyles.MEDIUM} variant="outline">
                    {task.priority}
                  </Badge>
                  {dueDate ? (
                    <span
                      className={cn(
                        "text-xs font-medium",
                        overdue ? "text-compliance-red" : "text-muted-foreground"
                      )}
                    >
                      Due {format(dueDate, "MMM d")}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">No due date</span>
                  )}
                  <div className="ml-auto flex items-center gap-2">
                    <Avatar className="h-8 w-8">
                      <AvatarImage
                        alt={task.assignee?.name ?? "Unassigned"}
                        src={task.assignee?.avatarUrl ?? task.assignee?.image ?? undefined}
                      />
                      <AvatarFallback>{initials ?? "UA"}</AvatarFallback>
                    </Avatar>
                    <span className="text-xs text-muted-foreground">
                      {task.assignee?.name ?? "Unassigned"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Upcoming deadlines</p>
            <p className="text-xs text-muted-foreground">Next seven days</p>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing due this week.</p>
          ) : null}
          {upcomingDeadlines.map((task) => {
            const dueDate = task.dueDate ? new Date(task.dueDate) : null;

            return (
              <div key={`${task.id}-deadline`} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{task.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {dueDate && isThisWeek(dueDate) ? "This week" : "Scheduled"}
                  </p>
                </div>
                <span className="text-xs font-medium text-muted-foreground">
                  {dueDate ? format(dueDate, "MMM d") : "TBD"}
                </span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
