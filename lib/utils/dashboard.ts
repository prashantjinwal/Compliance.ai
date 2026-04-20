export const dashboardDepartments = [
  "Legal",
  "IT",
  "Finance",
  "HR",
  "Operations"
] as const;

export const dashboardSeverityOrder = [
  "INFORMATIONAL",
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL"
] as const;

export type DashboardSeverity = (typeof dashboardSeverityOrder)[number];

export type HeatmapSelection =
  | {
      department: string;
      severity: DashboardSeverity;
    }
  | null;

export interface DashboardAlert {
  id: string;
  title: string;
  severity: DashboardSeverity;
  score: number;
  status: string;
  affectedDepartments: string[];
  regulationTitle: string;
  updatedAt: string;
  deadline: string | null;
}

export interface DashboardHeatmapCell {
  department: string;
  severity: DashboardSeverity;
  count: number;
}

export interface DashboardStatsResponse {
  openRisks: number;
  criticalRisks: number;
  tasksDueThisWeek: number;
  regulationsMonitored: number;
  weeklyDelta: number;
  risksByDepartment: Record<string, number>;
  risksBySeverity: Record<string, number>;
  riskHeatmap: DashboardHeatmapCell[];
  recentAlerts: DashboardAlert[];
  criticalAlertCount: number;
}

export interface RegulationFeedItem {
  id: string;
  externalId: string;
  title: string;
  summary: string;
  fullTextExcerpt: string;
  source: string;
  status: string;
  jurisdiction: string;
  category: string;
  sourceUrl: string;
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
}

export interface RegulationsResponse {
  items: RegulationFeedItem[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface TaskQueueItem {
  id: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  riskItem: {
    id: string;
    title: string;
    severity: string;
  };
  assignee: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    image: string | null;
  } | null;
}

export interface TaskQueueResponse {
  items: TaskQueueItem[];
  total: number;
}
