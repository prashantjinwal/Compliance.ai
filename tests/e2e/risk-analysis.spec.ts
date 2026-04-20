import { expect, test } from "@playwright/test";

import { authenticate, mockNotifications } from "./helpers";

test("analyzes a regulation and refreshes the dashboard with risk and task data", async ({ page }) => {
  await authenticate(page);
  await mockNotifications(page);

  let analyzed = false;

  await page.route("**/api/dashboard/stats", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        analyzed
          ? {
              openRisks: 7,
              criticalRisks: 3,
              tasksDueThisWeek: 5,
              regulationsMonitored: 27,
              weeklyDelta: 3,
              risksByDepartment: {
                Legal: 3,
                IT: 2,
                Finance: 1,
                HR: 0,
                Operations: 1
              },
              risksBySeverity: {
                INFORMATIONAL: 1,
                LOW: 1,
                MEDIUM: 1,
                HIGH: 2,
                CRITICAL: 2
              },
              riskHeatmap: [
                { department: "Legal", severity: "INFORMATIONAL", count: 0 },
                { department: "Legal", severity: "LOW", count: 0 },
                { department: "Legal", severity: "MEDIUM", count: 1 },
                { department: "Legal", severity: "HIGH", count: 1 },
                { department: "Legal", severity: "CRITICAL", count: 1 },
                { department: "IT", severity: "INFORMATIONAL", count: 0 },
                { department: "IT", severity: "LOW", count: 0 },
                { department: "IT", severity: "MEDIUM", count: 0 },
                { department: "IT", severity: "HIGH", count: 1 },
                { department: "IT", severity: "CRITICAL", count: 1 },
                { department: "Finance", severity: "INFORMATIONAL", count: 0 },
                { department: "Finance", severity: "LOW", count: 1 },
                { department: "Finance", severity: "MEDIUM", count: 0 },
                { department: "Finance", severity: "HIGH", count: 0 },
                { department: "Finance", severity: "CRITICAL", count: 0 },
                { department: "HR", severity: "INFORMATIONAL", count: 1 },
                { department: "HR", severity: "LOW", count: 0 },
                { department: "HR", severity: "MEDIUM", count: 0 },
                { department: "HR", severity: "HIGH", count: 0 },
                { department: "HR", severity: "CRITICAL", count: 0 },
                { department: "Operations", severity: "INFORMATIONAL", count: 0 },
                { department: "Operations", severity: "LOW", count: 0 },
                { department: "Operations", severity: "MEDIUM", count: 0 },
                { department: "Operations", severity: "HIGH", count: 1 },
                { department: "Operations", severity: "CRITICAL", count: 0 }
              ],
              recentAlerts: [
                {
                  id: "risk-99",
                  title: "GDPR notice obligations",
                  severity: "CRITICAL",
                  score: 8.8,
                  status: "OPEN",
                  affectedDepartments: ["Legal", "IT"],
                  regulationTitle: "GDPR Article 13",
                  updatedAt: "2026-04-19T00:00:00.000Z",
                  deadline: "2026-04-30T00:00:00.000Z"
                }
              ],
              criticalAlertCount: 1
            }
          : {
              openRisks: 6,
              criticalRisks: 2,
              tasksDueThisWeek: 4,
              regulationsMonitored: 27,
              weeklyDelta: 2,
              risksByDepartment: {
                Legal: 2,
                IT: 2,
                Finance: 1,
                HR: 0,
                Operations: 1
              },
              risksBySeverity: {
                INFORMATIONAL: 1,
                LOW: 1,
                MEDIUM: 2,
                HIGH: 1,
                CRITICAL: 1
              },
              riskHeatmap: [],
              recentAlerts: [],
              criticalAlertCount: 0
            }
      )
    });
  });

  await page.route("**/api/regulations?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "reg-1",
            externalId: "gdpr:13",
            title: "GDPR Article 13",
            summary: "Controllers must provide specific privacy disclosures.",
            fullTextExcerpt: "When personal data are collected...",
            source: "GDPR",
            status: "ACTIVE",
            jurisdiction: "EU",
            category: "Privacy",
            sourceUrl: "https://example.com/gdpr-13",
            publishedDate: "2026-04-18T00:00:00.000Z",
            effectiveDate: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-04-18T00:00:00.000Z",
            risk: analyzed
              ? {
                  id: "risk-99",
                  score: 8.8,
                  severity: "CRITICAL",
                  status: "OPEN",
                  title: "GDPR notice obligations"
                }
              : null
          }
        ],
        total: 1,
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
      body: JSON.stringify(
        analyzed
          ? {
              items: [
                  {
                    id: "task-99",
                    title: "Update privacy disclosures",
                    description: "Revise notices and disclosures.",
                    priority: "URGENT",
                    status: "TODO",
                    dueDate: "2026-04-25T00:00:00.000Z",
                    createdAt: "2026-04-19T00:00:00.000Z",
                    updatedAt: "2026-04-19T00:00:00.000Z",
                    riskItem: {
                      id: "risk-99",
                      title: "GDPR notice obligations",
                      severity: "CRITICAL"
                    },
                    assignee: null
                  }
                ],
              total: 1
            }
          : {
              items: [],
              total: 0
            }
      )
    });
  });

  await page.route("**/api/regulations/reg-1/analyze", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    analyzed = true;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        riskItem: {
          id: "risk-99",
          score: 8.8,
          severity: "CRITICAL",
          status: "OPEN",
          title: "GDPR notice obligations"
        },
        tasks: [
          {
            id: "task-99"
          }
        ]
      })
    });
  });

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Analyze", exact: true }).click();

  await expect(page.getByText("Analyzing")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Risk 8.8")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Update privacy disclosures").first()).toBeVisible({ timeout: 20_000 });
});
