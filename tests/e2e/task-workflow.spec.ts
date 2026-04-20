import { expect, test } from "@playwright/test";

import { authenticate, mockNotifications } from "./helpers";

test("updates a task status and records the change in the audit trail", async ({ page }) => {
  await authenticate(page);
  await mockNotifications(page);

  let currentStatus = "TODO";

  await page.route("**/api/dashboard/stats", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        openRisks: 3,
        criticalRisks: 1,
        tasksDueThisWeek: currentStatus === "DONE" ? 0 : 1,
        regulationsMonitored: 12,
        weeklyDelta: 1,
        risksByDepartment: {
          Legal: 1,
          IT: 1,
          Finance: 1,
          HR: 0,
          Operations: 0
        },
        risksBySeverity: {
          INFORMATIONAL: 0,
          LOW: 1,
          MEDIUM: 1,
          HIGH: 1,
          CRITICAL: 0
        },
        riskHeatmap: [],
        recentAlerts: [],
        criticalAlertCount: 0
      })
    });
  });

  await page.route("**/api/regulations?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [],
        total: 0,
        page: 1,
        limit: 10,
        hasMore: false
      })
    });
  });

  await page.route("**/api/tasks?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items:
          currentStatus === "DONE"
            ? []
            : [
                {
                  id: "task-1",
                  title: "Update privacy notice",
                  description: "Revise customer-facing notices.",
                  priority: "HIGH",
                  status: currentStatus,
                  dueDate: "2026-04-24T00:00:00.000Z",
                  createdAt: "2026-04-19T00:00:00.000Z",
                  updatedAt: "2026-04-19T00:00:00.000Z",
                  riskItem: {
                    id: "risk-1",
                    title: "GDPR privacy notice gap",
                    severity: "HIGH"
                  },
                  assignee: {
                    id: "user-2",
                    name: "Jordan Kim",
                    email: "jordan@acme.com",
                    avatarUrl: null,
                    image: null
                  }
                }
              ],
        total: currentStatus === "DONE" ? 0 : 1
      })
    });
  });

  await page.route("**/api/tasks/task-1", async (route) => {
    currentStatus = "DONE";

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        taskId: "task-1",
        status: "DONE"
      })
    });
  });

  await page.route("**/api/audit?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "audit-1",
            createdAt: "2026-04-19T10:00:00.000Z",
            action: "TASK_COMPLETED",
            entityType: "ComplianceTask",
            entityId: "task-1",
            entityLabel: "Update privacy notice",
            summary: "Marked task Update privacy notice complete",
            before: {
              status: "TODO"
            },
            after: {
              status: "DONE"
            },
            metadata: null,
            user: {
              id: "user-1",
              name: "Taylor Morgan",
              email: "taylor@acme.com",
              avatarUrl: null,
              image: null
            }
          }
        ],
        pagination: {
          page: 1,
          pageSize: 50,
          total: 1,
          totalPages: 1
        },
        filters: {
          actions: ["TASK_COMPLETED"],
          entityTypes: ["ComplianceTask"],
          users: [
            {
              id: "user-1",
              name: "Taylor Morgan",
              email: "taylor@acme.com",
              avatarUrl: null,
              image: null
            }
          ]
        },
        summary: {
          total: 1,
          uniqueUsers: 1,
          riskEvents: 0,
          taskEvents: 1,
          latestEventAt: "2026-04-19T10:00:00.000Z"
        }
      })
    });
  });

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Jordan Kim")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "TODO" }).click();
  await page.getByRole("menuitem", { name: "DONE" }).click();

  await expect(page.getByText("No active tasks are in the queue right now.")).toBeVisible({ timeout: 20_000 });

  await page.goto("/audit", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Marked task Update privacy notice complete")).toBeVisible({ timeout: 20_000 });
});
