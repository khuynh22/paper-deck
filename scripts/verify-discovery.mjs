import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium, devices } from "playwright";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const baseUrl = process.env.DISCOVERY_BASE_URL ?? "http://localhost:3000";
for (const url of [supabaseUrl, baseUrl]) {
  assert(url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
    "Discovery verification requires a local app and database");
}

const admin = createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const fixtureId = randomUUID();
const topic = `test.${fixtureId}`;
const venue = `Fixture ${fixtureId}`;
const query = `paging${fixtureId.replaceAll("-", "")}`;
const rows = Array.from({ length: 53 }, (_, index) => ({
  id: randomUUID(),
  title: `Paging fixture ${index} ${query}`,
  categories: [index === 50 ? "other.topic" : topic],
  venue: index === 51 ? "Other venue" : venue,
  published_at: index === 52 ? "2025-01-15T00:00:00Z" : "2026-01-15T23:59:59Z",
}));
const matchingHrefs = new Set(rows.slice(0, 50).map(row => `/paper/${row.id}`));

async function results(page, count, pageNumber) {
  await page.getByRole("navigation", { name: "Results pages" })
    .getByText(`Showing ${count} papers · Page ${pageNumber}`, { exact: true }).waitFor();
  const cards = page.locator("article h3 a:visible");
  await cards.nth(count).waitFor({ state: "hidden" });
  const links = await cards.evaluateAll(nodes =>
    nodes.map(node => node.getAttribute("href")));
  assert.equal(links.length, count);
  return links;
}

async function verify(page, path) {
  const isSearch = path === "/search";
  const selection = isSearch ? "q" : "tab";
  const selected = isSearch ? query : "famous";
  const clearUrl = new URL(path, baseUrl);
  clearUrl.searchParams.set(selection, selected);
  await page.goto(clearUrl.href);
  const unfiltered = await results(page, 40, 1);
  const apply = page.getByRole("button", { name: "Apply filters", exact: true });
  const clear = page.getByRole("link", { name: "Clear filters", exact: true });
  const search = isSearch ? page.getByRole("search").filter({ has: apply })
    .getByRole("searchbox", { name: "Search papers" }) : null;
  const filters = {
    topic: page.getByLabel("Topic / category", { exact: true }),
    venue: page.getByLabel("Venue", { exact: true }),
    from: page.getByLabel("Published from", { exact: true }),
    to: page.getByLabel("Published through", { exact: true }),
  };

  async function verifyClear(scenario) {
    await clear.click();
    await page.waitForURL(clearUrl.href);
    await results(page, 40, 1);
    const values = await Promise.all(Object.values(filters).map(input => input.inputValue()));
    assert.deepEqual(values, ["", "", "", ""], `Clear filters ${scenario} must empty Topic, Venue, and both dates`);
    if (search) assert.equal(await search.inputValue(), query);
    assert.deepEqual(await results(page, 40, 1), unfiltered);

    await apply.click();
    await page.waitForURL(url => url.pathname === path && url.href !== clearUrl.href);
    const submitted = new URL(page.url()).searchParams;
    assert.equal(submitted.get(selection), selected);
    assert.equal(submitted.has("page"), false);
    for (const name of Object.keys(filters)) assert.equal(submitted.get(name) ?? "", "");
    assert.deepEqual(await results(page, 40, 1), unfiltered);
  }

  await filters.topic.fill("cs.AI");
  await filters.venue.fill("Unsubmitted change");
  await filters.from.fill("2025-01-01");
  await filters.to.fill("2025-12-31");
  if (search) await search.fill("Unsubmitted search");
  await verifyClear("on the unfiltered page");

  await filters.topic.fill(topic);
  await filters.venue.fill(venue);
  await filters.from.fill("2026-01-01");
  await filters.to.fill("2026-01-15");
  await apply.click();
  const first = await results(page, 40, 1);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

  await page.getByRole("link", { name: "Next page", exact: true }).click();
  const second = await results(page, 10, 2);
  assert.deepEqual(new Set([...first, ...second]), matchingHrefs);
  const pageTwo = page.url();
  const nextParams = new URL(pageTwo).searchParams;
  assert.equal(nextParams.get("page"), "2");
  assert(nextParams.get("asof"));

  await page.locator("article h3 a").first().click();
  await page.waitForURL(new URL(second[0], baseUrl).href);
  await page.getByRole("heading", { level: 1, name: /^Paging fixture / }).waitFor();
  await page.goBack();
  await page.waitForURL(pageTwo);
  assert.equal(await filters.venue.inputValue(), venue);
  await page.reload();
  assert.deepEqual(await results(page, 10, 2), second);

  await verifyClear("on filtered page two");
  await page.goBack();
  await page.waitForURL(clearUrl.href);
  await page.goBack();
  await page.waitForURL(pageTwo);
  assert.deepEqual(await results(page, 10, 2), second);
  assert.deepEqual(await Promise.all(Object.values(filters).map(input => input.inputValue())),
    [topic, venue, "2026-01-01", "2026-01-15"], "Back after clearing must restore the applied filters");
  await page.goForward();
  await page.waitForURL(clearUrl.href);
  assert.deepEqual(await results(page, 40, 1), unfiltered);

  await filters.venue.fill("No matching venue");
  await apply.click();
  await page.getByText("No papers match this selection", { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.has("page"), false);
  await clear.click();
  await page.waitForURL(url => !url.searchParams.has("venue"));
  assert.equal(await filters.venue.inputValue(), "");

  await page.goto(`${path}?topic=invalid%27&page=-1`);
  await page.getByRole("alert").filter({ hasText: "Some invalid filters" }).waitFor();
}

const { error: seedError } = await admin.from("papers").insert(rows);
if (seedError) throw new Error(seedError.message);

const failures = [];
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.DISCOVERY_CHROMIUM });
  for (const [device, settings] of [["desktop", devices["Desktop Chrome"]], ["mobile", devices["iPhone 13"]]]) {
    const context = await browser.newContext({ ...settings, baseURL: baseUrl });
    try {
      const page = await context.newPage();
      for (const path of ["/", "/search"]) {
        try {
          await verify(page, path);
          console.log(`Discovery passed on ${device}: ${path}`);
        } catch (error) {
          failures.push(new Error(`${device}: ${path}`, { cause: error }));
        }
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  const { error } = await admin.from("papers").delete().in("id", rows.map(row => row.id));
  if (error) throw new Error(error.message);
}
if (failures.length) throw new AggregateError(failures, "Discovery browser verification failed");
