import { expect, test } from "@playwright/test";

/** The site without ships and trade. Build it with VITE_OFF=ships,trade, serve it, and give its address in OFF_URL. */
const url = process.env.OFF_URL ?? "";
test.skip(!url, "needs the build without ships and trade");

test("nothing of ships or trade is read, shown or published", async ({ page, request }) => {
  const asked: string[] = [], errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:\/\/(?!localhost)/, (route) => { asked.push(route.request().url()); return route.abort(); });
  await page.goto(url);
  await page.locator(".shell").waitFor();
  await expect(page.locator(".rooms")).toContainText("Money");
  await expect(page.locator(".rooms")).not.toContainText(/Ships|Trade/);
  for (const hash of ["#/status", "#/privacy", "#/country:ESP", "#/change:2026-11-01", "#/money", "#/people", "#/ships"]) {
    await page.goto(`${url}${hash}`);
    await page.waitForTimeout(700);
    await expect(page.locator("body")).not.toContainText(/PortWatch|Comtrade|Suez/);
  }
  await page.goto(`${url}#/route:,`);
  await expect(page.getByText("We no longer show ships.")).toBeVisible();
  expect(asked.filter((a) => /arcgis|portwatch|comtrade/i.test(a))).toEqual([]);
  expect(errors).toEqual([]);
  expect(Object.keys((await (await request.get(`${url}data/world.json`)).json()).trade)).toEqual([]);
});
