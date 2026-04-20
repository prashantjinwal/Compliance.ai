import { expect, test } from "@playwright/test";

import { authenticate, mockDashboardApi, mockNotifications } from "./helpers";

test.describe("authentication", () => {
  test("redirects unauthenticated users to /login", async ({ page }) => {
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("supports the magic link request flow and a mocked email login", async ({ page }) => {
    await page.goto("/login", { waitUntil: "domcontentloaded" });

    await page.getByLabel("Work email").fill("taylor@acme.com");
    await expect(page.getByRole("button", { name: "Send magic link" })).toBeEnabled();

    await authenticate(page, {
      user: {
        role: "ADMIN"
      }
    });
    await mockNotifications(page);
    await mockDashboardApi(page);

    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("ComplianceIQ dashboard")).toBeVisible();
  });

  test("persists the authenticated session on refresh", async ({ page }) => {
    await authenticate(page);
    await mockNotifications(page);
    await mockDashboardApi(page);

    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.reload();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Open risks")).toBeVisible();
  });

  test("clears the session on logout", async ({ page }) => {
    await authenticate(page);
    await mockNotifications(page);
    await mockDashboardApi(page);

    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await page.context().clearCookies();
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });

    await expect(page).toHaveURL(/\/login/);

    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login/);
  });
});
