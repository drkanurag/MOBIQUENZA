import { test, expect } from "@playwright/test";

test("smartphone catalogue loads with phone cards", async ({ page }) => {
  await page.goto("/phones");
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator(".phone-card").first()).toBeVisible({ timeout: 15_000 });
});

test("technology news interface loads", async ({ page }) => {
  await page.goto("/news");
  await expect(page.getByRole("heading", { name: /updated|pulse|news/i }).first()).toBeVisible();
});

test("admin endpoint rejects unauthorized users", async ({ request }) => {
  const response = await request.get("/api/catalog/admin/overview");
  expect([401, 403]).toContain(response.status());
});

test("mobile navigation is not duplicated at 390px width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toHaveCount(1);
});

test("consumer tools, My Smartphone, and Software Support routes render", async ({ page }) => {
  await page.goto("/guides");
  await expect(page.getByRole("heading", { name: /EMI Estimator/i })).toBeVisible();

  await page.goto("/account/my-phone");
  await expect(page.getByRole("heading", { name: /My Smartphone Hub/i })).toBeVisible();

  await page.goto("/software-support");
  await expect(page.getByRole("heading", { name: /Software Support/i })).toBeVisible();
});
