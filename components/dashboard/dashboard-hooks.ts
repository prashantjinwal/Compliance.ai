"use client";

import {
  InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";

import type {
  DashboardStatsResponse,
  RegulationsResponse,
  TaskQueueResponse
} from "@/lib/utils/dashboard";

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

export const dashboardKeys = {
  stats: ["dashboard", "stats"] as const,
  regulations: (filters: { source?: string; status?: string }) =>
    ["dashboard", "regulations", filters] as const,
  tasks: (limit: number) => ["dashboard", "tasks", limit] as const
};

export function useDashboardStats() {
  return useQuery({
    queryKey: dashboardKeys.stats,
    queryFn: () => getJson<DashboardStatsResponse>("/api/dashboard/stats"),
    refetchInterval: 60_000
  });
}

export function useDashboardRegulations(filters: { source?: string; status?: string }) {
  return useInfiniteQuery({
    queryKey: dashboardKeys.regulations(filters),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({
        page: String(pageParam),
        limit: "10"
      });

      if (filters.source) {
        params.set("source", filters.source);
      }

      if (filters.status) {
        params.set("status", filters.status);
      }

      return getJson<RegulationsResponse>(`/api/regulations?${params.toString()}`);
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    refetchInterval: 60_000
  });
}

export function useTaskQueue(limit = 8) {
  return useQuery({
    queryKey: dashboardKeys.tasks(limit),
    queryFn: () => getJson<TaskQueueResponse>(`/api/tasks?dashboard=1&limit=${limit}`),
    refetchInterval: 60_000
  });
}

export function useTaskStatusMutation(limit = 8) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: string }) =>
      getJson<{ taskId: string; status: string }>(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status })
      }),
    onMutate: async ({ taskId, status }) => {
      const queryKey = dashboardKeys.tasks(limit);
      await queryClient.cancelQueries({ queryKey });

      const previous = queryClient.getQueryData<TaskQueueResponse>(queryKey);

      queryClient.setQueryData<TaskQueueResponse>(queryKey, (current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,
          items: current.items.map((task) =>
            task.id === taskId
              ? {
                  ...task,
                  status,
                  updatedAt: new Date().toISOString()
                }
              : task
          )
        };
      });

      return { previous, queryKey };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: dashboardKeys.tasks(limit) }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.stats })
      ]);
    }
  });
}

export function updateRegulationFeedAfterAnalyze(
  queryClient: ReturnType<typeof useQueryClient>,
  filters: { source?: string; status?: string },
  regulationId: string,
  nextRisk: RegulationsResponse["items"][number]["risk"]
) {
  queryClient.setQueryData<InfiniteData<RegulationsResponse>>(
    dashboardKeys.regulations(filters),
    (current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          items: page.items.map((item) =>
            item.id === regulationId
              ? {
                  ...item,
                  risk: nextRisk
                }
              : item
          )
        }))
      };
    }
  );
}
