"use client";

import { ShieldAlert, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { useDashboardStats } from "@/components/dashboard/dashboard-hooks";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const STORAGE_KEY = "complianceiq-critical-risk-banner";

export function AlertBanner({
  onFocusCritical
}: {
  onFocusCritical?: () => void;
}) {
  const { data } = useDashboardStats();
  const [dismissed, setDismissed] = useState(false);

  const alertSignature = useMemo(
    () => String(data?.criticalAlertCount ?? 0),
    [data?.criticalAlertCount]
  );

  useEffect(() => {
    if (!data) {
      return;
    }

    const storedSignature = window.localStorage.getItem(STORAGE_KEY);
    setDismissed(storedSignature === alertSignature);
  }, [alertSignature, data]);

  if (!data || data.criticalAlertCount === 0 || dismissed) {
    return null;
  }

  return (
    <Card className="overflow-hidden border-compliance-red/30 bg-compliance-red/10">
      <CardContent className="flex flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex gap-3">
            <div className="rounded-2xl bg-compliance-red/15 p-3 text-compliance-red">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-compliance-red">
                {data.criticalAlertCount} critical regulation-linked risk
                {data.criticalAlertCount === 1 ? "" : "s"} need attention
              </p>
              <p className="mt-1 text-sm text-compliance-red/80">
                Score 9+ exposures are open in the workspace. Triage these before they cascade into task
                backlogs.
              </p>
            </div>
          </div>
          <button
            aria-label="Dismiss critical alert banner"
            className="rounded-full p-1 text-compliance-red/70 transition hover:bg-compliance-red/10 hover:text-compliance-red"
            onClick={() => {
              window.localStorage.setItem(STORAGE_KEY, alertSignature);
              setDismissed(true);
            }}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div>
          <Button
            className="bg-compliance-red text-white hover:bg-compliance-red/90"
            onClick={onFocusCritical}
            size="sm"
          >
            Review critical risks
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
