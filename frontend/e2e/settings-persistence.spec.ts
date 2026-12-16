import { expect, test } from "@playwright/test";

test("high contrast and dark theme persist across a reload", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("switch", { name: "Toggle high contrast" }).click();
  await expect(html).toHaveAttribute("data-high-contrast", "true");
  await page.keyboard.press("Escape");

  // The toggle cycles System, Light, Dark.
  const theme = page.getByRole("button", { name: /^Theme:/ });
  await theme.click();
  await theme.click();
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.reload();

  await expect(html).toHaveAttribute("data-high-contrast", "true");
  await expect(html).toHaveAttribute("data-theme", "dark");
  const stored = await page.evaluate(() => localStorage.getItem("dewordle_visual_settings"));
  expect(JSON.parse(stored ?? "{}").theme).toBe("dark");
});
