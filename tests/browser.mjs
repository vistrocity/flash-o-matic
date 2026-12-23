// Smoke test of the whole page against stand-in OpenWrt servers.
// Needs Playwright with Chromium:  node tests/browser.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".png": "image/png" };

const server = createServer(async (req, res) => {
  let path = normalize(req.url.split("?")[0]);
  if (path.endsWith("/")) path += "index.html";
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] || "text/plain" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});

const json = (route, body, status = 200) => route.fulfill({
  status, contentType: "application/json",
  headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
  body: JSON.stringify(body),
});

function downloads(route) {
  const url = route.request().url();
  if (url.endsWith(".versions.json")) return json(route, { stable_version: "25.12.0", versions_list: ["25.12.0"] });
  if (url.endsWith(".overview.json")) return json(route, { profiles: [{ id: "demo", target: "a/b", titles: [{ title: "Demo Router" }] }] });
  if (url.endsWith("index.json")) return json(route, { packages: { "luci-app-sqm": "1", "luci-app-adblock-fast": "1", "luci-app-package-manager": "1" } });
  return json(route, {
    version_code: "r1", arch_packages: "x", linux_kernel: { version: "1", release: "1", vermagic: "v" },
    default_packages: ["base-files"],
    profiles: { demo: { device_packages: [], images: [{ name: "stock.bin", type: "sysupgrade" }] } },
  });
}

await new Promise((ready) => server.listen(0, ready));
const home = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // The router list answers "busy" for the first `busy` requests.
  let busy = 1;
  await page.route("https://downloads.openwrt.org/**", (route) =>
    route.request().url().endsWith(".overview.json") && busy-- > 0 ? json(route, {}, 503) : downloads(route));
  await page.route("https://sysupgrade.openwrt.org/**", (route) =>
    route.request().method() === "OPTIONS" ? json(route, {})
      : json(route, { request_hash: "h1", bin_dir: "h1", images: [{ name: "built.bin", type: "sysupgrade" }] }));

  await page.goto(home);
  // One busy reply is retried without the visitor doing anything.
  await page.waitForSelector("#device-search:not([disabled])");
  assert.equal(await page.isVisible("#error"), false);
  // A server that stays busy gets a reassuring message and a refresh button.
  busy = 4;
  await page.reload();
  await page.waitForSelector('#error button:has-text("Refresh now")', { timeout: 20000 });
  assert.match(await page.textContent("#error"), /Don't worry, just refresh/);
  await page.click("#error button");
  await page.waitForSelector("#device-search:not([disabled])");
  await page.fill("#device-search", "demo");
  await page.click("#device-results button");
  await page.waitForSelector("#device-info p");
  await page.click('.preset:has-text("Everyday home")');

  // A jargon tooltip opens without ticking the card it sits in.
  await page.click('#catalog summary:has-text("VPN & remote access")');
  const card = page.locator('#catalog .card:has(code:text-is("luci-proto-wireguard"))');
  await card.locator(".term").first().click();
  assert.equal(await page.isVisible("#tip"), true);
  assert.equal(await card.locator("input").isChecked(), false);
  await page.keyboard.press("Escape");

  // Share link with and without the router.
  const share = async () => {
    await page.click("#share");
    await page.waitForSelector("#share-result:not([hidden])");
    return page.inputValue("#share-link");
  };
  assert.match(await share(), /id=demo.*add=/);
  await page.uncheck("#share-router");
  const link = await share();
  assert.doesNotMatch(link, /id=|version=/);
  assert.match(link, /add=luci-app-sqm/);

  await page.click("#build");
  await page.waitForSelector("#result .images a");

  await page.setViewportSize({ width: 360, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  // The banner clips overflow, so check its contents separately.
  assert.ok(await page.evaluate(() => [...document.querySelectorAll(".hero *")]
    .every((n) => n.closest("svg") || n.getBoundingClientRect().right <= innerWidth)));
  assert.deepEqual(errors, []);
  console.log("Browser test passed");
} finally {
  await browser.close();
  server.close();
}
