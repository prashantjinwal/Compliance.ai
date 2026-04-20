"use client";

import { useRef, useState } from "react";

import { AlertBanner } from "@/components/dashboard/AlertBanner";
import { DashboardErrorBoundary } from "@/components/dashboard/dashboard-error-boundary";
import { RecentAlertsPanel } from "@/components/dashboard/RecentAlertsPanel";
import { RegulationFeed } from "@/components/dashboard/RegulationFeed";
import { RiskHeatmap } from "@/components/dashboard/RiskHeatmap";
import { RiskSummaryCards } from "@/components/dashboard/RiskSummaryCards";
import { TaskQueue } from "@/components/dashboard/TaskQueue";
import type { HeatmapSelection } from "@/lib/utils/dashboard";

export function DashboardShell() {
  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<HeatmapSelection>(null);
  const alertsRef = useRef<HTMLDivElement | null>(null);

  return (
    <div className="space-y-6">
      <DashboardErrorBoundary title="Critical banner failed to render">
        <AlertBanner
          onFocusCritical={() => {
            setSelectedHeatmapCell(null);
            alertsRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "start"
            });
          }}
        />
      </DashboardErrorBoundary>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,30%)_minmax(0,45%)_minmax(280px,25%)]">
        <div className="space-y-6">
          <DashboardErrorBoundary title="Risk summary failed to render">
            <RiskSummaryCards />
          </DashboardErrorBoundary>
          <div ref={alertsRef}>
            <DashboardErrorBoundary title="Recent alerts failed to render">
              <RecentAlertsPanel
                filter={selectedHeatmapCell}
                onClearFilter={() => setSelectedHeatmapCell(null)}
              />
            </DashboardErrorBoundary>
          </div>
        </div>

        <div className="space-y-6">
          <DashboardErrorBoundary title="Risk heatmap failed to render">
            <RiskHeatmap onSelectCell={setSelectedHeatmapCell} selectedCell={selectedHeatmapCell} />
          </DashboardErrorBoundary>
          <DashboardErrorBoundary title="Regulation feed failed to render">
            <RegulationFeed />
          </DashboardErrorBoundary>
        </div>

        <div className="space-y-6">
          <DashboardErrorBoundary title="Task queue failed to render">
            <TaskQueue />
          </DashboardErrorBoundary>
        </div>
      </div>
    </div>
  );
}
