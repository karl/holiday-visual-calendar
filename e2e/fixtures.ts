import { test as base, expect, type Page } from "@playwright/test";

export const test = base.extend<{ invite: string; calendar: string }>({
  context: async ({ context, baseURL }, use) => {
    await context.route("**/*", route => new URL(route.request().url()).origin === baseURL
      ? route.continue() : route.abort());
    await context.route("**/_vercel/insights/**", route => route.fulfill({ status: 204 }));
    await use(context);
  },
  invite: async ({ request }, use) => {
    const response = await request.post("/__fixture");
    expect(response.ok()).toBeTruthy();
    await use("/invite#" + await response.text());
  },
  calendar: async ({ page, invite }, use) => {
    await page.goto(invite);
    await page.getByLabel("Calendar title").fill("Winter break");
    await page.getByLabel("Start date").fill("2026-12-14");
    await page.getByLabel("Number of days").fill("28");
    await page.getByRole("button", { name: "Create calendar" }).click();
    await expect(page.getByRole("heading", { name: "Winter break" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Day options for/ })).toHaveCount(28);
    await use(page.url());
  },
});
export { expect };

export const options = (page: Page, date = "Mon 14 Dec 2026") =>
  page.getByRole("button", { name: "Day options for " + date });

export async function caption(page: Page, original: string, value: string) {
  const heading = page.getByRole("heading", { name: original, exact: true }).first();
  await heading.getByText(original, { exact: true }).click();
  const input = page.getByRole("heading").getByRole("textbox");
  await input.fill(value);
  await input.press("Enter");
}

export async function saved(page: Page) {
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible({ timeout: 10000 });
}

export function auth(url: string) {
  const { origin, pathname, hash } = new URL(url);
  return {
    api: "/api/calendar/" + pathname.split("/").pop(),
    headers: { Origin: origin, Authorization: "Bearer " + hash.slice(1) },
  };
}
