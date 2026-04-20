"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Bell, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  data: Record<string, unknown> | null;
  createdAt: string;
};

type NotificationsResponse = {
  items: NotificationItem[];
  unreadCount: number;
};

async function getJson<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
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

function notificationHref(notification: NotificationItem) {
  const href = notification.data?.href;
  if (typeof href === "string" && href.startsWith("/")) {
    return href;
  }

  const taskId = notification.data?.taskId;
  if (typeof taskId === "string") {
    return `/tasks?taskId=${taskId}`;
  }

  const riskItemId = notification.data?.riskItemId;
  if (typeof riskItemId === "string") {
    return `/risks?riskId=${riskItemId}`;
  }

  const regulationId = notification.data?.regulationId;
  if (typeof regulationId === "string") {
    return `/regulations?regulationId=${regulationId}`;
  }

  return "/dashboard";
}

export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const queryKey = ["notifications", "bell"];

  const notificationsQuery = useQuery({
    queryKey,
    queryFn: () =>
      getJson<NotificationsResponse>("/api/notifications?limit=10&unread=true"),
    refetchInterval: 30_000
  });

  const markReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      getJson(`/api/notifications/${notificationId}`, {
        method: "PATCH"
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
    }
  });

  const markAllReadMutation = useMutation({
    mutationFn: () =>
      getJson("/api/notifications/mark-all-read", {
        method: "POST"
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      toast({
        variant: "destructive",
        title: "Could not mark notifications as read",
        description: error instanceof Error ? error.message : "Please try again."
      });
    }
  });

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const notifications = notificationsQuery.data?.items ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="relative" size="icon" variant="outline">
          <Bell className="h-4 w-4" />
          {unreadCount > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-compliance-red px-1 text-[10px] font-semibold text-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
          <span className="sr-only">Open notifications</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[360px]">
        <DropdownMenuLabel className="flex items-center justify-between gap-4">
          <span>Notifications</span>
          <Button
            disabled={unreadCount === 0 || markAllReadMutation.isPending}
            onClick={() => markAllReadMutation.mutate()}
            size="sm"
            variant="ghost"
          >
            {markAllReadMutation.isPending ? "..." : "Mark all read"}
          </Button>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {notificationsQuery.isLoading ? (
          <div className="flex items-center justify-center p-6 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading notifications...
          </div>
        ) : null}
        {!notificationsQuery.isLoading && notifications.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            No unread notifications right now.
          </div>
        ) : null}
        {notifications.map((notification) => (
          <DropdownMenuItem
            key={notification.id}
            className={cn(
              "flex cursor-pointer flex-col items-start gap-1 rounded-2xl p-4",
              !notification.isRead && "bg-slate-900/[0.03]"
            )}
            onSelect={(event) => {
              event.preventDefault();
              markReadMutation.mutate(notification.id, {
                onSuccess: async () => {
                  await queryClient.invalidateQueries({ queryKey });
                  router.push(notificationHref(notification));
                },
                onError: (error) => {
                  toast({
                    variant: "destructive",
                    title: "Could not open notification",
                    description:
                      error instanceof Error ? error.message : "Please try again."
                  });
                }
              });
            }}
          >
            <div className="flex w-full items-start justify-between gap-3">
              <p className="line-clamp-1 font-medium">{notification.title}</p>
              <Badge variant="secondary">{notification.type.replaceAll("_", " ")}</Badge>
            </div>
            <p className="line-clamp-2 text-sm text-muted-foreground">{notification.body}</p>
            <p className="text-xs text-muted-foreground">
              {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
            </p>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
