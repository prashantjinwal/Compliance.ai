import { expect, test } from "@playwright/test";

import { authenticate, mockNotifications, mockSession } from "./helpers";

test("streams a chat response, renders citations, and supports new chats and prompt shortcuts", async ({ page }) => {
  await authenticate(page);
  await mockSession(page);
  await mockNotifications(page);

  await page.route("**/api/chat", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/plain; charset=utf-8",
      body: "GDPR requires controllers to explain how user data is processed.\n\nSOURCES:[\"reg-1\"]"
    });
  });

  await page.route("**/api/regulations?ids=reg-1", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "reg-1",
            title: "GDPR Article 13",
            summary: "Privacy notice requirements for controllers.",
            source: "GDPR",
            status: "ACTIVE",
            jurisdiction: "EU",
            effectiveDate: "2025-01-01T00:00:00.000Z",
            sourceUrl: "https://example.com/gdpr-13"
          }
        ]
      })
    });
  });

  await page.goto("/chat", { waitUntil: "domcontentloaded" });
  await page.waitForResponse((response) => response.url().includes("/api/auth/session") && response.ok());

  await expect(
    page.getByText("Ask ComplianceIQ anything about your regulatory posture.")
  ).toBeVisible({ timeout: 20_000 });
  const composer = page.getByPlaceholder(
    "Ask about compliance obligations, conflicting regulations, or what to do next..."
  );

  await composer.evaluate((element) => {
    (element as HTMLTextAreaElement).focus();
  });
  await page.keyboard.insertText("What are my GDPR obligations for user data?");
  await expect(composer).toHaveValue("What are my GDPR obligations for user data?");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("GDPR requires controllers")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("[GDPR] GDPR Article 13")).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "New chat" }).click();
  await expect(
    page.getByText("Ask ComplianceIQ anything about your regulatory posture.")
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Summarize new financial regulations from this week" }).click();

  await expect(
    page.getByRole("heading", { name: "Summarize new financial regulations from this week" })
  ).toBeVisible({ timeout: 20_000 });

  await expect(page.getByText("Sources used")).toBeVisible({ timeout: 20_000 });
});
