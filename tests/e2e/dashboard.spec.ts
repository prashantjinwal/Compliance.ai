import { expect, test } from "@playwright/test";

import { authenticate, mockDashboardApi, mockNotifications } from "./helpers";

test("dashboard renders stats cards, heatmap, regulation feed, and loading skeletons", async ({ page }) => {
  await authenticate(page);
  await mockNotifications(page);
  await mockDashboardApi(page, {
    statsDelayMs: 600,
    regulationsDelayMs: 600,
    tasksDelayMs: 600
  });

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });

  await expect(page.locator(".animate-pulse").first()).toBeVisible();
  await expect(page.getByText("Open risks")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Risk heatmap" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Regulation feed" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("GDPR Article 13").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Task queue" })).toBeVisible({ timeout: 20_000 });
});
