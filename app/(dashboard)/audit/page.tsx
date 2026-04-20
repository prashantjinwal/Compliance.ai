import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AuditLogViewer } from "@/components/audit/AuditLogViewer";
import { can } from "@/lib/auth/permissions";

export default async function AuditPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  if (!can(session, "audit:view")) {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight">Audit trail</h2>
        <p className="mt-2 max-w-3xl text-muted-foreground">
          Review every critical compliance action across risks, tasks, regulations, alerts, and team changes.
        </p>
      </div>
      <AuditLogViewer />
    </div>
  );
}
