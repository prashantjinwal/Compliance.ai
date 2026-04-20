import type { Page } from "@playwright/test";

export const BASE_URL = "http://127.0.0.1:3000";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type E2EUserOverride = Partial<{
  id: string;
  userId: string;
  organizationId: string;
  role: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  image: string | null;
}>;

export function encodeE2ESession(session?: {
  user?: E2EUserOverride;
  expires?: string;
}) {
  return Buffer.from(
    JSON.stringify({
      user: {
        id: "user-1",
        userId: "user-1",
        organizationId: "org-1",
        role: "COMPLIANCE_OFFICER",
        name: "Taylor Morgan",
        email: "taylor@acme.com",
        avatarUrl: null,
        image: null,
        ...session?.user
      },
      expires:
        session?.expires ??
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    }),
    "utf8"
  ).toString("base64url");
}

export async function authenticate(page: Page, session?: Parameters<typeof encodeE2ESession>[0]) {
  await page.context().addCookies([
    {
      name: "complianceiq-e2e-session",
      value: encodeE2ESession(session),
      domain: "127.0.0.1",
      path: "/",
      httpOnly: false,
      sameSite: "Lax"
    }
  ]);
}

export async function mockSession(page: Page, session?: Parameters<typeof encodeE2ESession>[0]) {
  await page.route("**/api/auth/session**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: session?.user?.id ?? "user-1",
          userId: session?.user?.userId ?? "user-1",
          organizationId: session?.user?.organizationId ?? "org-1",
          role: session?.user?.role ?? "COMPLIANCE_OFFICER",
          name: session?.user?.name ?? "Taylor Morgan",
          email: session?.user?.email ?? "taylor@acme.com",
          avatarUrl: session?.user?.avatarUrl ?? null,
          image: session?.user?.image ?? null
        },
        expires:
          session?.expires ??
          new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      })
    });
  });
}

export async function mockNotifications(page: Page) {
  await page.route("**/api/notifications?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [],
        unreadCount: 0
      })
    });
  });
}

export async function mockDashboardApi(page: Page, options?: {
  stats?: Record<string, unknown>;
  regulations?: Record<string, unknown>;
  tasks?: Record<string, unknown>;
  statsDelayMs?: number;
  regulationsDelayMs?: number;
  tasksDelayMs?: number;
}) {
  await page.route("**/api/dashboard/stats", async (route) => {
    if (options?.statsDelayMs) {
      await sleep(options.statsDelayMs);
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        options?.stats ?? {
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
          riskHeatmap: [
            { department: "Legal", severity: "INFORMATIONAL", count: 0 },
            { department: "Legal", severity: "LOW", count: 0 },
            { department: "Legal", severity: "MEDIUM", count: 1 },
            { department: "Legal", severity: "HIGH", count: 1 },
            { department: "Legal", severity: "CRITICAL", count: 0 },
            { department: "IT", severity: "INFORMATIONAL", count: 0 },
            { department: "IT", severity: "LOW", count: 0 },
            { department: "IT", severity: "MEDIUM", count: 1 },
            { department: "IT", severity: "HIGH", count: 0 },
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
            { department: "Operations", severity: "MEDIUM", count: 1 },
            { department: "Operations", severity: "HIGH", count: 0 },
            { department: "Operations", severity: "CRITICAL", count: 0 }
          ],
          recentAlerts: [
            {
              id: "risk-1",
              title: "GDPR privacy notice gap",
              severity: "HIGH",
              score: 8.2,
              status: "OPEN",
              affectedDepartments: ["Legal", "IT"],
              regulationTitle: "GDPR Article 13",
              updatedAt: "2026-04-18T10:00:00.000Z",
              deadline: "2026-05-02T00:00:00.000Z"
            }
          ],
          criticalAlertCount: 1
        }
      )
    });
  });

  await page.route("**/api/regulations?**", async (route) => {
    const url = new URL(route.request().url());
    const ids = url.searchParams.get("ids");

    if (ids) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          items: ids.split(",").map((id) => ({
            id,
            title: "GDPR Article 13",
            summary: "Privacy notice requirements for controllers.",
            source: "GDPR",
            status: "ACTIVE",
            jurisdiction: "EU",
            effectiveDate: "2025-01-01T00:00:00.000Z",
            sourceUrl: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679"
          }))
        })
      });
      return;
    }

    if (options?.regulationsDelayMs) {
      await sleep(options.regulationsDelayMs);
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        options?.regulations ?? {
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
              risk: null
            }
          ],
          total: 1,
          page: 1,
          limit: 10,
          hasMore: false
        }
      )
    });
  });

  await page.route("**/api/tasks?**", async (route) => {
    if (options?.tasksDelayMs) {
      await sleep(options.tasksDelayMs);
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        options?.tasks ?? {
          items: [
            {
              id: "task-1",
              title: "Update privacy notice",
              description: "Revise customer-facing notices.",
              priority: "HIGH",
              status: "TODO",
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
          total: 1
        }
      )
    });
  });
}
