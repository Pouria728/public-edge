import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Outside services are replaced with small fixed answers, so a failure here is always ours. */
const day = (back: number) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const json = (body: unknown) => ({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });

const PASSAGES = [["p1", "Suez Canal", 30.6, 32.3, 60, 36], ["p2", "Panama Canal", 9.1, -79.7, 35, 35]] as const;
const PORT = { portid: "port1", portname: "Rotterdam", country: "Netherlands", ISO3: "NLD", lat: 51.95, lon: 4.1, vessel_count_total: 30000, industry_top1: "Oil", industry_top2: "", industry_top3: "" };
const SHANGHAI = { ...PORT, portid: "port2", portname: "Shanghai", country: "China", ISO3: "CHN", lat: 31.23, lon: 121.6, vessel_count_total: 41000 };

async function open(page: Page, hash = "", broken: string[] = []) {
  await page.route(/^https?:\/\/(?!localhost)/, (route) => {
    const url = decodeURIComponent(route.request().url()).replaceAll("+", " ");
    if (broken.some((b) => url.includes(b))) return route.fulfill({ status: 503 });
    const features = (rows: object[]) => route.fulfill(json({ features: rows.map((attributes) => ({ attributes })) }));
    if (url.includes("PortWatch_chokepoints_database"))
      return features(PASSAGES.map(([portid, portname, lat, lon]) => ({ ...PORT, portid, portname, lat, lon })));
    if (url.includes("outStatistics"))
      return features(PASSAGES.flatMap(([portid, , , , usual]) => [2019, 2020, 2021, 2022, 2023].map((year) => ({ portid, year, total: usual, tanker: 10, container: 10 }))));
    // The long history of one passage: a week of low traffic a year ago, and the one running now.
    if (url.includes("Daily_Chokepoints_Data") && url.includes("portid ="))
      return features(Array.from({ length: 900 }, (_, i) => 903 - i).map((b) => ({ date: day(b), n_total: b < 10 || (b > 380 && b < 400) ? 36 : 60 + (b % 3) })));
    if (url.includes("Daily_Chokepoints_Data")) {
      const [from, to = "9999"] = [...url.matchAll(/DATE '([\d-]+)'/g)].map((m) => m[1]);
      return features(Array.from({ length: 747 }, (_, i) => 750 - i).filter((b) => day(b) >= from && day(b) < to).flatMap((b) =>
        PASSAGES.map(([portid, , , , usual, now]) => ({ date: day(b), portid, n_total: b < 10 ? now : usual + (b % 3), n_tanker: 10, n_container: 10 }))));
    }
    if (url.includes("PortWatch_ports_database")) return features(url.includes("resultOffset=0") ? [PORT, SHANGHAI] : []);
    if (url.includes("Daily_Ports_Data")) return features(Array.from({ length: 300 }, (_, i) => ({ date: day(303 - i), portcalls: 80, portcalls_tanker: 20, portcalls_container: 30 })));
    if (url.includes("earthquake.usgs.gov"))
      return route.fulfill(json({ features: [
        { id: "big", properties: { mag: 7.2, place: "Test Island", time: Date.now() - 36e5, url: "https://example.org", alert: null }, geometry: { coordinates: [33, 31, 10] } },
        { id: "old", properties: { mag: 6.4, place: "Old Town", time: Date.now() - 40 * 864e5, url: "https://example.org", alert: null }, geometry: { coordinates: [100, 0, 10] } },
      ] }));
    if (url.includes("publicreporting.cftc.gov")) {
      const [k, code] = url.includes("72hh") ? ["m_money_positions", "088691"] : ["lev_money_positions", "13874A"];
      const tail = url.includes("72hh") ? "_all" : "";
      return route.fulfill(json(Array.from({ length: 165 }, (_, i) => ({ report_date_as_yyyy_mm_dd: day((164 - i) * 7 + 5), cftc_contract_market_code: code, open_interest_all: "1000", [`${k}_long${tail}`]: String(i === 164 && tail ? 900 : 300 + (i % 9)), [`${k}_short${tail}`]: "200" }))));
    }
    if (url.includes("eonet")) return route.fulfill(json({ events: [] }));
    if (url.includes("api.github.com") && url.includes("/runs?"))
      return route.fulfill(json({ workflow_runs: ["success", "success", "failure", "success"].map((conclusion, i) => ({ id: i, status: "completed", conclusion, created_at: `${day(i)}T04:23:00Z`, updated_at: `${day(i)}T05:00:00Z`, html_url: "https://github.com/x" })) }));
    if (url.includes("api.github.com")) return route.fulfill(json([{ number: 7, title: "Ship counts are late", html_url: "https://github.com/x", created_at: `${day(2)}T05:00:00Z`, user: { login: "github-actions[bot]" } }]));
    return route.abort();
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`./${hash}`);
  await page.locator(".shell").waitFor(); // the introduction comes first, the page itself a moment later
  return errors;
}
const feed = (page: Page) => page.getByTestId("feed");
const three = (page: Page) => page.getByTestId("three");
const room = (page: Page, name: string) => page.locator(".rooms").getByRole("button", { name }).click();
/** The first page, with the whole list open. */
async function openList(page: Page, broken: string[] = []) {
  const errors = await open(page, "", broken);
  await page.getByRole("button", { name: /^See all \d+ unusual things/ }).click({ timeout: 25_000 });
  return errors;
}
const later = async (page: Page) => page.getByRole("button", { name: "Go back in time" }).click();

test("the first page is calm: three things, and the rest one step away", async ({ page }) => {
  const errors = await open(page);
  await expect(three(page).locator("li button")).toHaveCount(3);
  await expect(three(page)).toContainText(/\d+% fewer ships at Suez Canal/);
  await expect(three(page)).toContainText("Funds' bet on Gold is the most positive in 3 years");
  for (const hidden of [".timeline", ".rail", ".ticker", ".room"]) await expect(page.locator(hidden)).toHaveCount(0);
  await page.getByRole("button", { name: /^See all/ }).click();
  await expect(feed(page).getByText(/fewer ships than usual, Suez Canal/)).toBeVisible();
  await expect(feed(page).getByText("Earthquake, Test Island", { exact: true })).toBeVisible();
  await expect(feed(page).getByText(/Panama/)).toHaveCount(0);
  await expect(feed(page).getByText("Earthquake, Old Town", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("every part has its own page and address", async ({ page }) => {
  const errors = await open(page);
  for (const [name, title, path, line] of [["Ships and trade", "Ships and trade", "ships", "Suez Canal"], ["Money and markets", "Money and markets", "money", "Gold"], ["Big players", "Big players", "people", ""], ["My list", "My list", "list", ""]]) {
    await room(page, name);
    await expect(page.locator(".room h2")).toHaveText(title);
    await expect(page).toHaveURL(new RegExp(`#/${path}$`));
    if (line) await expect(page.locator(".room .line", { hasText: line })).toBeVisible();
  }
  await page.goBack();
  await expect(page.locator(".room h2")).toHaveText("Big players");
  await page.reload();
  await expect(page.locator(".room h2")).toHaveText("Big players");
  await expect(page.locator(".map")).toHaveCount(0); // no globe where nothing has a place
  await room(page, "Money and markets");
  await page.locator(".room .line", { hasText: "Gold" }).click();
  await expect(page.locator(".inspector")).toBeVisible();
  await expect(page.locator(".room .line", { hasText: "Gold" })).toBeVisible(); // the list stays beside it
  await room(page, "Today");
  await expect(three(page)).toBeVisible();
  await expect(page.locator(".map").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("the reader chooses topics, and the first page keeps to them", async ({ page }) => {
  await open(page);
  await expect(three(page)).toContainText("Suez Canal");
  await page.getByRole("button", { name: "Choose your topics" }).click();
  await page.locator(".chips").getByText("Gold and metals").click();
  await page.locator(".chips").getByText("Grain and food").click();
  await page.keyboard.press("Escape");
  await expect(three(page).locator("li button")).toHaveCount(1);
  await expect(three(page)).toContainText("Funds' bet on Gold");
  await expect(page.getByText("Nothing unusual now in: Grain and food.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Your topics: 2" })).toBeVisible();
  await expect(three(page).locator("li button")).toHaveCount(1);
  await page.getByRole("button", { name: /^See all 1 / }).click();
  await expect(feed(page).locator(".row", { hasText: "Suez Canal" })).toHaveCount(0);
  await page.getByRole("button", { name: "Today", exact: true }).last().click();
  await page.getByRole("button", { name: "Your topics: 2" }).click();
  await page.getByRole("button", { name: "Show everything again" }).click();
  await expect(three(page)).toContainText("Suez Canal");
});

test("turning a layer off removes it from the list", async ({ page }) => {
  await openList(page);
  await expect(feed(page).getByText(/ships than usual, Suez Canal/)).toBeVisible();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("switch", { name: "Show Shipping passages" }).click({ force: true });
  await expect(feed(page).getByText(/ships than usual, Suez Canal/)).toHaveCount(0);
  await expect(feed(page).getByText("Earthquake, Test Island", { exact: true })).toBeVisible();
});

test("opening a passage explains it, links what is nearby, and goes back", async ({ page }) => {
  await openList(page);
  await feed(page).getByText(/ships than usual, Suez Canal/).click();
  await expect(page.getByRole("heading", { name: "Suez Canal", exact: true })).toBeVisible();
  await expect(page.getByText("Ships a day, one year")).toBeVisible();
  await expect(page).toHaveURL(/#\/passage:p1/);
  await page.locator(".inspector .row", { hasText: "Earthquake, Test Island" }).click();
  await expect(page.getByRole("link", { name: "Open at USGS" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Suez Canal", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(feed(page)).toBeVisible();
});

test("search opens a country with its partners as counted by both sides", async ({ page }) => {
  await open(page);
  await room(page, "Ships and trade");
  await page.getByRole("tab", { name: "Between countries" }).click();
  await expect(page.locator(".line.shift").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/Country, company/).fill("germany");
  await page.getByRole("button", { name: /Germany/ }).first().click();
  await expect(page.getByRole("heading", { name: "Germany", exact: true })).toBeVisible();
  await expect(page.getByText("Exports, seen from both sides")).toBeVisible();
  await page.getByRole("button", { name: "Open as workspace" }).click();
  await expect(page.locator(".inspector.wide")).toBeVisible();
  expect((await page.locator(".inspector").boundingBox())!.width).toBeGreaterThan(700);
});

test("moving the date shows what was unusual then", async ({ page }) => {
  await openList(page);
  await expect(feed(page).getByText("Earthquake, Test Island", { exact: true })).toBeVisible();
  await later(page);
  const slider = page.getByRole("slider", { name: "Date shown" });
  for (let i = 0; i < 39; i++) await slider.press("ArrowLeft");
  await expect(feed(page).getByText("Earthquake, Old Town", { exact: true })).toBeVisible();
  await expect(feed(page).getByText("Earthquake, Test Island", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(feed(page).getByText("Earthquake, Test Island", { exact: true })).toBeVisible();
});

test("an insider purchase shows who bought and the SEC report", async ({ page }) => {
  await openList(page);
  await page.locator(".segments, .head-controls").getByText("30d").click();
  await feed(page).locator(".row", { hasText: "bought" }).first().click();
  await expect(page.getByText("Who bought")).toBeVisible();
  await expect(page.locator(".pair a").first()).toHaveAttribute("href", /sec\.gov/);
});

test("an extreme bet by funds is listed and explained", async ({ page }) => {
  await openList(page);
  await feed(page).locator(".row", { hasText: "Funds' bet on Gold is the most positive in 3 years" }).click();
  await expect(page.getByText(/more that gain when Gold rises/)).toBeVisible();
  await room(page, "Money and markets");
  await page.getByRole("tab", { name: "Interest" }).click();
  await expect(page.getByText("10 years", { exact: true })).toBeVisible();
});

test("ideas explain why, and lessons lead to live data and the original", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Ideas to look into" }).click();
  await expect(page.getByText("not advice to buy")).toBeVisible();
  await expect(page.locator(".ideas", { hasText: "Supply lines" }).getByText(/Suez Canal: \d+% fewer ships/)).toBeVisible();
  await page.getByRole("button", { name: "Today", exact: true }).last().click();
  await page.getByRole("button", { name: "Lessons from great investors" }).click();
  await expect(page.getByRole("link", { name: "Letter to shareholders, 1987" })).toHaveAttribute("href", /berkshirehathaway\.com/);
  await page.getByRole("button", { name: "See loans and savings" }).click();
  await expect(page.locator(".room").getByText("Bank deposits", { exact: true })).toBeVisible();
});

test("the brief sums up the day and leads into the chain", async ({ page }) => {
  await openList(page);
  await expect(page.getByRole("heading", { name: "Today in one minute" })).toBeVisible();
  await page.locator(".brief button", { hasText: "Suez Canal" }).click();
  await expect(page.getByText("Follow the chain")).toBeVisible();
  await expect(page.locator(".chain")).toContainText("Is nature in the way?");
  await expect(page.locator(".read")).toContainText("Nature nearby");
});

test("any US company can be opened by name", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/Country, company/).fill("exxon mobil");
  await page.getByRole("button", { name: /\(XOM\)/ }).click();
  await expect(page.getByRole("heading", { name: /\(XOM\)/ })).toBeVisible();
  await expect(page.getByText("Last insider purchase")).toBeVisible();
  await expect(page.getByText("None on file")).toHaveCount(0);
});

test("an unusual passage shows how earlier times went", async ({ page }) => {
  await open(page, "#/passage:p1");
  const past = page.locator(".section", { hasText: "Earlier times with fewer ships" });
  await expect(past).toContainText("Typically lasted");
  await expect(past).toContainText("Few examples");
  await expect(past.locator(".pair")).toHaveCount(1);
});

test("followed things stay on the list and say what changed", async ({ page }) => {
  await open(page, "#/passage:p1");
  await page.getByRole("button", { name: "Follow" }).click();
  await room(page, "My list");
  await expect(page.locator(".watch")).toContainText("Suez Canal");
  await expect(page.getByText("Nothing changed on your list of 1")).toBeVisible();
  // As if the last visit had seen another value.
  await page.evaluate(() => localStorage.setItem("public-edge:list", JSON.stringify([{ id: "passage:p1", seen: "+3%", at: "2026-01-05T00:00:00Z" }])));
  await page.reload();
  await page.getByRole("button", { name: "My list, 1 changed" }).click();
  await expect(page.locator(".watch")).toContainText("Was 3% more on 5 Jan");
  await page.getByRole("button", { name: "Mark as read" }).click();
  await expect(page.getByText("Nothing changed on your list of 1")).toBeVisible();
  await page.getByRole("button", { name: "Stop following Suez Canal" }).click();
  await expect(page.locator(".watch")).toHaveCount(0);
});

test("a blockade that has lasted a year is still called unusual", async ({ page }) => {
  await open(page);
  await page.route(/outStatistics/, (r) => r.fulfill(json({ features: [2019, 2020, 2021, 2022, 2023].map((year) => ({ attributes: { portid: "p2", year, total: 100, tanker: 60, container: 10 } })) })));
  await page.goto("./#/passage:p2");
  await page.reload();
  await expect(page.locator(".subject")).toContainText("in 2019 to 2023 it was 100");
  await expect(page.locator(".read")).toContainText("This is no passing dip");
  await expect(page.locator(".section", { hasText: "Compared with 2019 to 2023" })).toContainText("65% fewer");
});

test("a company is tied to what moves its industry", async ({ page }) => {
  await page.route("**/data/companies.json", (r) => r.fulfill(json({ through: day(1), companies: { GLD1: ["Test Gold"] }, groups: { GLD1: "gold" } })));
  await open(page, "#/stock:GLD1");
  const box = page.locator(".section", { hasText: "What moves its business" });
  await expect(box).toContainText("Funds' bet on Gold");
  await box.locator("button.row").first().click();
  await expect(page.getByRole("heading", { name: /bet on Gold/ })).toBeVisible();
});

test("what we do not measure is said, with the place to look", async ({ page }) => {
  await page.route("**/data/companies.json", (r) => r.fulfill(json({ through: day(1), companies: { BIO1: ["Test Bio"], ODD1: ["Test Odd"] }, groups: { BIO1: "drugs" } })));
  await open(page, "#/stock:BIO1");
  const box = page.locator(".section", { hasText: "What moves its business" });
  await expect(box).toContainText("Nothing we measure says much about this");
  await expect(box.getByRole("link", { name: /ClinicalTrials/ })).toHaveAttribute("href", /spons=Test%20Bio/);
  await page.goto("./#/stock:ODD1");
  await expect(box).toContainText("We cannot say");
});

for (const [name, hash] of [["first screen", ""], ["ships", "#/ships"], ["money", "#/money"], ["big players", "#/people"], ["my list", "#/list"], ["passage", "#/passage:p1"], ["status", "#/status"], ["company", "#/stock:UBER"], ["purchases", "#/purchases"], ["privacy", "#/privacy"], ["two days", `#/change:${day(60)}`], ["two companies", "#/versus:OXY,XOM"], ["the quarter", "#/quarter"], ["sea route", "#/route:port2,port1"]] as const)
  test(`readable with a screen reader and in low contrast: ${name}`, async ({ page }) => {
    await open(page, hash);
    await expect(page.locator(!hash ? ".three button" : hash.includes(":") || /purchases|quarter|privacy|status/.test(hash) ? ".subject" : ".room h2").first()).toBeVisible();
    if (name === "sea route") await expect(page.getByText("This is the shortest way on a map")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("iframe").analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target} ${n.any[0]?.message ?? ""}`).join(" | ")}`)).toEqual([]);
  });

test("a source that is down is named, and the rest keeps working", async ({ page }) => {
  await openList(page, ["earthquake.usgs.gov"]);
  await expect(page.getByRole("button", { name: /sources down/ })).toBeVisible({ timeout: 25_000 });
  await page.getByRole("button", { name: /sources down/ }).click();
  await expect(page.locator(".sources").getByText("Not answering").first()).toBeVisible();
  await expect(feed(page).getByText(/ships than usual, Suez Canal/)).toBeVisible();
});

test("the small window on the globe stays inside it, so the page never jumps", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, "#/country:USA");
  const map = page.locator(".maplibregl-map"), tip = page.locator(".tip");
  await expect(map).toBeVisible({ timeout: 25_000 });
  await page.waitForTimeout(3000); // the flight to the country
  const r = (await map.boundingBox())!;
  let seen = 0;
  const steps = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
  for (const [x, y] of [[0.5, 0.5], ...steps.map((s) => [0.99, s]), ...steps.map((s) => [s, 0.98])]) {
    await page.mouse.move(r.x + r.width * x, r.y + r.height * y);
    await page.waitForTimeout(120);
    if (!(await tip.count())) continue;
    seen++;
    const t = (await tip.boundingBox())!;
    expect(t.x).toBeGreaterThanOrEqual(r.x);
    expect(t.y).toBeGreaterThanOrEqual(r.y);
    expect(t.x + t.width).toBeLessThanOrEqual(r.x + r.width);
    expect(t.y + t.height).toBeLessThanOrEqual(r.y + r.height);
    expect(await page.evaluate(() => [...document.querySelectorAll("*")].filter((e) => e.contains(document.querySelector(".tip")) && /auto|scroll/.test(getComputedStyle(e).overflow) && (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight)).length)).toBe(0);
  }
  expect(seen).toBeGreaterThan(2);

  // Beside the globe there is nothing to name; on it there is.
  await page.goto("about:blank");
  await open(page);
  await expect(map).toBeVisible({ timeout: 25_000 });
  await page.waitForTimeout(2500);
  const g = (await map.boundingBox())!;
  for (const y of [0.3, 0.4, 0.5, 0.6]) {
    await page.mouse.move(g.x + g.width - 12, g.y + g.height * y);
    await page.waitForTimeout(100);
    await expect(tip).toHaveCount(0);
  }
  await page.mouse.move(g.x + g.width * 0.55, g.y + g.height * 0.5);
  await expect(tip).toBeVisible();
});

test("a purchase is laid out for and against before anyone follows it", async ({ page }) => {
  const id = "320187-20260414", person = { name: "Jane Doe", role: "Director", bought: day(40), filed: day(38), value: 1_060_750, price: 42.43, url: "https://www.sec.gov/x" };
  await page.route("**/data/feed.json", async (r) => {
    const body = await (await r.fetch()).json();
    await r.fulfill({ json: { ...body, alerts: [{ id, date: day(38), last: day(38), ticker: "NKE", company: "NIKE", place: null, headline: "Jane Doe bought", reasons: ["Large"], rules: ["record"], rare: false, total: person.value, purchases: [person] }] } });
  });
  await page.route("**/data/cases.json", (r) => r.fulfill({ json: { cases: { [id]: { people: [{ name: "Jane Doe", habit: false, earlier: [[day(200), 58.97]], grew: 0.24 }], paid: 42.43, sales: [], later: [[day(5), day(6), 37.59]], books: { end: day(60), filed: day(30), span: "quarter", sales: [90e6, 100e6] } } } } }));
  await open(page, `#/insider:${id}`);
  const box = page.locator(".case");
  await expect(box).toContainText("They paid $42.43.");
  await expect(box).toContainText("11% less");
  await expect(box.locator(".good")).toContainText("Jane Doe added 24% to their own shares");
  await expect(box.locator(".bad")).toContainText("$58.97");
  await expect(box.locator(".bad")).toContainText("sells 10% less than a year ago");
  await expect(box.locator(".open")).toContainText("Why they bought");
  await expect(box).toContainText("Counting them did not pick winners");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).include(".case").analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test("data that is older than it should be is marked as late", async ({ page }) => {
  await page.route("**/data/feed.json", async (r) => {
    const body = await (await r.fetch()).json();
    await r.fulfill({ json: { ...body, data_through: day(12), yields: [...body.yields.slice(0, -1), [day(9), 4, 4, 4, 4]] } });
  });
  await open(page);
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  const layer = (name: string) => page.locator(".layer", { hasText: name });
  await expect(layer("Insider buying").getByText(/^to .*, late$/)).toBeVisible();
  await expect(layer("Shipping passages").getByText(/^to /)).not.toContainText("late");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /1 late|1 of 8 sources late/ }).click();
  await expect(page.locator(".sources > div", { hasText: "Insider buying" })).toContainText("may miss what happened since");
  await expect(page.locator(".sources > div", { hasText: "Interest rates" })).toContainText("Later than usual");
  await expect(page.locator(".sources > div", { hasText: "Shipping passages" })).not.toContainText("Later than usual");
});

test("a link opens straight on a port", async ({ page }) => {
  await open(page, "#/port:port1");
  await expect(page.getByRole("heading", { name: "Port of Rotterdam" })).toBeVisible();
  await expect(page.getByText(/Weekly average to/)).toBeVisible();
});

test("on a phone nothing is wider than the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(three(page)).toContainText("Suez Canal");
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  for (const name of ["Ships and trade", "Money and markets", "Big players", "My list"]) {
    await room(page, name);
    await expect(page.locator(".room h2")).toHaveText(name);
    expect(await wide()).toBeLessThanOrEqual(0);
  }
});

test("Escape closes the sources first, then the item, and the list is where it was", async ({ page }) => {
  await openList(page);
  const row = feed(page).locator(".row", { hasText: /ships than usual, Suez Canal/ });
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".inspector")).toBeFocused();
  await page.getByRole("button", { name: /sources/ }).click();
  await expect(page.locator(".sources")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".sources")).toHaveCount(0);
  await expect(page.locator(".inspector")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(feed(page)).toBeVisible();
});

test("closing an item returns the keyboard and the scroll position", async ({ page }) => {
  await openList(page);
  await page.locator(".head-controls").getByText("Everything").click();
  await page.locator(".head-controls").getByText("30d").click();
  await expect(feed(page).locator(".row").nth(8)).toBeVisible();
  await feed(page).evaluate((e) => { e.scrollTop = 700; });
  await page.waitForTimeout(300);
  const row = feed(page).locator(".row").nth(12);
  const id = await row.getAttribute("data-id");
  await row.focus();
  const top = await feed(page).evaluate((e) => e.scrollTop);
  await page.keyboard.press("Enter");
  await expect(page.locator(".inspector")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-id="${id}"]`)).toBeFocused();
  expect(Math.abs((await feed(page).evaluate((e) => e.scrollTop)) - top)).toBeLessThan(80);
});

test("a link keeps the date it was made on", async ({ page }) => {
  await open(page, `#/passage:p1?date=${day(40)}`);
  await expect(page.locator(".subject")).toContainText("Suez Canal");
  await expect(page.locator(".level")).toHaveText("Normal");
  await expect(page.getByRole("button", { name: "Back to today" })).toBeVisible();
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page).toHaveURL(/passage:p1$/);
});

test("purchases can be filtered, sorted, shared and downloaded", async ({ page }) => {
  await open(page, "#/purchases");
  await expect(page.locator(".table-sum")).toContainText(/\d+ purchases/);
  await page.getByLabel("Company or person").fill("INTC, OXY");
  await expect(page.locator(".buys tbody tr").first()).toContainText("INTC");
  await expect(page).toHaveURL(/find=INTC/);
  await page.getByRole("button", { name: /Value/ }).or(page.locator("th", { hasText: "Value" })).first().click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV" }).click()]);
  expect(file.suggestedFilename()).toMatch(/^insider-purchases-.*\.csv$/);
});

test("search prefers the country and the investor over companies with a similar name", async ({ page }) => {
  await open(page);
  for (const [text, title] of [["Germany", "Germany"], ["Berkshire", "Berkshire Hathaway"]]) {
    await page.keyboard.press("Control+k");
    await page.getByPlaceholder(/Country, company/).fill(text);
    await expect(page.locator(".mantine-Spotlight-action").nth(1)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator(".subject h2")).toHaveText(title);
  }
});

test("when our own file is down the page says so, and the method stays readable", async ({ page }) => {
  await page.route("**/data/feed.json", (r) => r.fulfill({ status: 503 }));
  await open(page);
  await room(page, "Money and markets");
  await page.getByRole("tab", { name: "Interest" }).click();
  await expect(page.locator(".room").getByText("Our nightly data file did not load.").first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "How it works" }).first().click();
  await expect(page.getByRole("link", { name: "Code, tests and full results" })).toBeVisible();
});

test("on a phone the opened item is on screen, and the explanation is within reach", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await expect(page.locator(".what")).toContainText("Facts, not advice");
  await page.getByRole("button", { name: "How it works" }).first().click();
  await expect(page.getByText("When something gets a colour")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/Country, company/).fill("INTC");
  await page.getByRole("button", { name: /\(INTC\)/ }).first().click();
  await expect(page.locator(".subject")).toBeInViewport();
  await page.reload(); // the same as arriving by a link
  await expect(page.locator(".subject")).toBeInViewport({ ratio: 0.9 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the timeline stretches to a year, and a link to an old day does so by itself", async ({ page }) => {
  const errors = await open(page);
  await expect(three(page)).toContainText("Suez Canal");
  await later(page);
  await expect(page.locator(".bars span")).toHaveCount(91);
  await page.locator(".span").getByText("1y").click();
  await expect(page.locator(".bars span")).toHaveCount(366);
  await page.goto("about:blank");
  await open(page, `#/passage:p1?date=${day(300)}`);
  await expect(page.locator(".level")).toHaveText("Normal");
  await expect(page.locator(".bars span")).toHaveCount(366);
  expect(errors).toEqual([]);
});

test("two days can be put side by side, shared, and turned round", async ({ page }) => {
  await open(page);
  await later(page);
  await page.getByRole("button", { name: "What changed?" }).click();
  const row = page.locator(".then button", { hasText: "Suez Canal" });
  await expect(row).toContainText("became unusual");
  await expect(row).toContainText("40"); // six days of 36 and one normal day
  await page.getByLabel("First day").fill(day(200));
  await expect(page).toHaveURL(new RegExp(`change:${day(200)}`));
  await expect(row).toContainText("became unusual");
  await page.getByLabel("First day").fill(day(0));
  await expect(page.getByText(/Choose a first day before/)).toBeVisible();
  await page.getByRole("button", { name: "A month" }).click();
  await row.click();
  await expect(page.locator(".subject h2")).toHaveText("Suez Canal");
});

test("the quarter of all large investors is one table that leads to the companies", async ({ page }) => {
  const errors = await open(page, "#/quarter");
  await expect(page.getByRole("heading", { name: "What they did with the same shares" })).toBeVisible();
  await page.getByPlaceholder("Find a share").fill("alphabet");
  await expect(page.locator(".buys tbody tr")).toHaveCount(1);
  await expect(page.locator(".buys tbody tr")).toContainText(/Sold/);
  await page.locator(".buys .cell").click();
  await expect(page).toHaveURL(/#\/stock:GOOGL/);
  expect(errors).toEqual([]);
});

test("a holding that was only partly sold is not called gone", async ({ page }) => {
  await page.route("**/data/feed.json", async (r) => {
    const f = await (await r.fetch()).json();
    f.investors = [{ ...f.investors[0], held: [], moves: [], gone: [["Exxon Mobil", -1e8, -0.6], ["Occidental Petroleum", -2e8, null]] }];
    await r.fulfill({ json: f });
  });
  await open(page, "#/versus:OXY,XOM");
  await expect(page.locator(".versus")).toContainText("Nothing left");
  await expect(page.locator(".versus")).toContainText("Some left");
});

test("the keyboard alone adds the right company, and unknown tickers are named", async ({ page }) => {
  await open(page, "#/versus:OXY,ZZZZQ");
  await expect(page.getByText(/no US company with the ticker ZZZZQ/)).toBeVisible();
  const box = page.locator(".pick input").first();
  await box.fill("XOM");
  await box.press("Enter");
  await expect(page).toHaveURL(/#\/versus:OXY,XOM/);
  await box.fill("cvx");
  await box.press("Escape");
  await expect(page.getByRole("heading", { name: "Side by side" })).toBeVisible();
});

test("a pasted search opens with Enter, and names work side by side", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/Country, company/).fill("intel vs nvidia");
  await expect(page.getByText("Compare INTC and NVDA")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/versus:INTC,NVDA/);
});

test("a source that is down is not blamed on the item, and nature stays unknown", async ({ page }) => {
  await open(page, "#/passage:p1", ["earthquake.usgs.gov"]);
  await expect(page.getByText(/We could not check/)).toBeVisible({ timeout: 20_000 });
  await open(page, "#/quake:big", ["earthquake.usgs.gov"]);
  await page.reload();
  await expect(page.getByText(/USGS did not answer/)).toBeVisible({ timeout: 20_000 });
});

test("companies are compared from a company page and from the search", async ({ page }) => {
  await open(page, "#/stock:OXY");
  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByText(/Choose one more company/)).toBeVisible();
  await page.getByRole("combobox", { name: "Two or three companies" }).fill("XOM");
  await page.getByRole("option", { name: /\(XOM\)/ }).click();
  await expect(page.locator(".versus thead")).toContainText("XOM");
  await expect(page.locator(".versus")).toContainText("Berkshire Hathaway");
  await expect(page).toHaveURL(/versus:OXY(,|%2C)XOM/);
  await page.keyboard.press("Escape");
  await page.locator(".top .search").click();
  await page.getByPlaceholder(/Country, company/).fill("intc vs nvda");
  await page.getByRole("button", { name: /Compare INTC and NVDA/ }).click();
  await expect(page.locator(".versus thead")).toContainText("NVDA");
});

test("a phone starts with the light globe and gets the full one when it is touched", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  const errors = await open(page);
  await expect(page.locator(".map.light")).toContainText("Suez Canal");
  await expect(page.locator(".map.light")).toContainText(/\d+% fewer ships/);
  await page.waitForTimeout(1500);
  expect(asked.filter((u) => /GlobeMap|countries-50m/.test(u))).toEqual([]);
  await page.getByRole("button", { name: "Turn the globe" }).click();
  await expect(page.locator(".map.light")).toHaveCount(0);
  await expect(page.locator(".map canvas")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a mark on the light globe opens its subject", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.locator(".map.light text", { hasText: "Suez Canal" }).click();
  await expect(page.getByRole("heading", { name: "Suez Canal", exact: true })).toBeVisible();
});

test("a sea route shows each passage on the way and the way around", async ({ page }) => {
  const errors = await open(page, "#/route:port2,port1");
  const panel = page.locator(".inspector");
  await expect(panel.getByRole("heading", { name: "Shanghai to Rotterdam" })).toBeVisible();
  await expect(panel.locator(".read")).toContainText("Many ships that used to pass Suez Canal no longer do. The way around is");
  await expect(panel.getByRole("heading", { name: "The way around" })).toBeVisible();
  await expect(panel.locator(".chain").first()).toContainText(/Suez Canal.*\d\d% fewer/s);
  await panel.getByRole("button", { name: "Turn the route around" }).click();
  await expect(panel.getByRole("heading", { name: "Rotterdam to Shanghai" })).toBeVisible();
  await expect(page).toHaveURL(/route:port1,port2/);
  expect(errors).toEqual([]);
});

test("a sea route is found by typing it, and can be followed", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder(/Country, company/).fill("china to rotterdam");
  await page.getByRole("button", { name: /Sea route: Shanghai to Rotterdam/ }).click();
  await expect(page.getByRole("heading", { name: "Shanghai to Rotterdam" })).toBeVisible();
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await room(page, "My list");
  await expect(page.locator(".watch")).toContainText("Shanghai to Rotterdam");
  await expect(page.locator(".watch")).toContainText("1 unusual");
});

test("a sea route works on a phone and says so when the ports are missing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "#/route:port2,port1", ["PortWatch_ports_database"]);
  await expect(page.locator(".inspector")).toContainText("did not send its list of ports", { timeout: 20000 });
});

test("a passage says why it is disturbed, what it carries and whether prices felt it", async ({ page }) => {
  await open(page);
  await page.route(/outStatistics/, (r) => r.fulfill(json({ features: [2019, 2020, 2021, 2022, 2023].map((year) => ({ attributes: { portid: "p2", portname: "Strait of Hormuz", year, total: 100, tanker: 60, container: 10, capacity_avg: 3e6, capacity_tanker_avg: 2.1e6, capacity_dry_bulk_avg: 4e5, capacity_container_avg: 4e5, capacity_general_cargo_avg: 1e5, capacity_roro_avg: 0 } })) })));
  await page.goto("./#/passage:p2");
  await page.reload();
  await expect(page.getByRole("heading", { name: "What passes here, and for whom?" })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("70% on tankers")).toBeVisible();
});

test("a price chart is one that can be read day by day", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("embed-widget")) asked.push(r.url()); });
  await open(page, "#/bet:088691");
  await expect(page.getByText("Move along the line to read the price on any day.")).toBeVisible({ timeout: 25_000 });
  await expect.poll(() => asked.join()).toContain("embed-widget-symbol-overview.js");
});

test("the reader can switch TradingView off, and erase what the browser keeps", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("tradingview")) asked.push(r.url()); });
  await open(page);
  await page.getByRole("button", { name: "Choose your topics" }).click();
  await page.locator("label", { hasText: "Oil and gas" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Privacy and legal" }).click();
  await expect(page).toHaveURL(/#\/privacy$/);
  await page.locator("label", { hasText: "Show prices from TradingView" }).click();
  await page.goto("./#/stock:UBER");
  await expect(page.getByText("You switched prices off").first()).toBeVisible();
  await room(page, "Money and markets");
  await page.getByRole("tab", { name: "Prices" }).click();
  await expect(page.locator(".room").getByText("You switched prices off")).toBeVisible();
  expect(asked).toEqual([]);
  await page.goto("./#/privacy");
  await page.getByRole("button", { name: "Erase all of it" }).click();
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Yes, erase" }).click()]);
  await expect(page.locator(".subject")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== "public-edge:seen"))).toEqual([]);
});

test("the status page tells how the nights went and which source is down", async ({ page }) => {
  const errors = await open(page, "", ["earthquake.usgs.gov"]);
  await page.getByRole("button", { name: "Is everything working?" }).click();
  await expect(page).toHaveURL(/#\/status$/);
  const status = page.locator(".status");
  await expect(status).toContainText("The last 2 nights went well.");
  await expect(status.locator(".nights").first().locator("li")).toHaveCount(4);
  await expect(status).toContainText("Ship counts are late");
  await expect(status.locator(".sub")).toContainText("2 of 8 sources do not answer", { timeout: 25_000 }); // the news source never answers in these tests
  await expect(status.locator(".sub")).toContainText("1 known problem.");
  expect(errors).toEqual([]);
});
test("when GitHub is silent, the status page says so and claims nothing", async ({ page }) => {
  await open(page, "#/status", ["api.github.com"]);
  await expect(page.getByText("GitHub did not tell us how the last nights went.")).toBeVisible({ timeout: 25_000 });
  await expect(page.locator(".status")).not.toContainText("No known problems");
});

test("Spain has its own page in Money, with its source", async ({ page }) => {
  const errors = await open(page);
  await room(page, "Money and markets");
  await page.getByRole("tab", { name: "Spain" }).click();
  for (const name of ["Shop sales", "Factory and mine output", "Cost of living", "Visitors from abroad", "Homes sold"]) await expect(page.locator(".room .line", { hasText: name })).toBeVisible();
  await expect(page.locator(".room").getByRole("link", { name: "INE" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("ships come back by themselves when PortWatch answers again", async ({ page }) => {
  test.setTimeout(70_000);
  await page.addInitScript(() => { Math.random = () => 0; }); // the shortest wait, 20 seconds
  const broken = ["arcgis"];
  await open(page, "#/ships", broken);
  await expect(page.getByText("IMF PortWatch is not answering now.")).toBeVisible({ timeout: 20_000 });
  broken.length = 0;
  await expect(page.locator(".room .line", { hasText: "Suez Canal" })).toBeVisible({ timeout: 35_000 });
});
