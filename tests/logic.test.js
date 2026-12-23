import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BUILTIN, CATEGORIES, PACKAGES, PRESETS } from "../js/catalog.js";
import * as L from "../js/logic.js";
import { definition, splitTerms } from "../js/glossary.js";
import { QUESTIONS, recommend } from "../js/quiz.js";
import { STEPS, checklistFor, checklistText } from "../js/checklist.js";

const info = {
  default_packages: ["base-files", "dnsmasq", "wpad-basic-mbedtls"],
  version_code: "r1",
  profiles: { dev: { device_packages: ["kmod-ath10k", "-dnsmasq"] } },
};

test("base list honours device exclusions and adds the dashboard", () => {
  const base = L.basePackages(info, "dev");
  assert.ok(base.includes("-dnsmasq"));
  assert.ok(!base.includes("dnsmasq"));
  assert.ok(base.includes("luci"));
});

test("full wpad replaces the basic one", () => {
  const out = L.finalPackages(L.basePackages(info, "dev"), new Set(["wpad-mbedtls"]), new Set());
  assert.ok(out.includes("wpad-mbedtls"));
  assert.ok(!out.includes("wpad-basic-mbedtls"));
});

test("removed packages are dropped", () => {
  const out = L.finalPackages(["a", "b"], new Set(["c"]), new Set(["b"]));
  assert.deepEqual(out, ["a", "c"]);
});

test("device search ignores spacing and dashes", () => {
  const devices = L.flattenDevices({ profiles: [
    { id: "tplink_archer-c7-v2", target: "ath79/generic", titles: [{ vendor: "TP-Link", model: "Archer C7", variant: "v2" }] },
  ] });
  assert.equal(L.searchDevices(devices, "tplink c7").length, 1);
  assert.equal(L.searchDevices(devices, "netgear").length, 0);
});

test("share links round-trip and reject odd names", () => {
  const s = L.encodeState({ version: "25.12.0", device: { id: "x", target: "a/b" }, added: new Set(["curl"]), removed: new Set() });
  assert.deepEqual([...L.decodeState(s).added], ["curl"]);
  assert.equal(L.decodeState("add=<script>").added.size, 0);
});

test("catalog is consistent", () => {
  const ids = PACKAGES.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  const categories = new Set(CATEGORIES.map((c) => c.id));
  for (const p of PACKAGES) assert.ok(categories.has(p.category), p.id);
  for (const preset of PRESETS) for (const id of preset.packages) assert.ok(ids.includes(id), id);
  assert.ok(Object.keys(BUILTIN).length);
});

test("every catalog package exists in the OpenWrt sources", () => {
  const titles = JSON.parse(readFileSync(new URL("../data/titles.json", import.meta.url)));
  // Defined through build templates that the title script does not expand.
  const templated = new Set(["openvpn-openssl", "luci-app-acme", "tcpdump"]);
  const missing = PACKAGES.map((p) => p.id).filter((id) => !titles[id] && !templated.has(id));
  assert.deepEqual(missing, []);
});

test("index list covers feeds, target and kernel modules", () => {
  const urls = L.indexUrls("x", "25.12.7", { target: "a/b" }, {
    arch_packages: "mips", linux_kernel: { version: "6", release: "1", vermagic: "abc" },
  }).map((u) => u.url);
  assert.ok(urls.includes("x/releases/25.12.7/packages/mips/luci/index.json"));
  assert.ok(urls.includes("x/releases/25.12.7/targets/a/b/kmods/6-1-abc/index.json"));
});

test("missing packages, allowing library version suffixes", () => {
  const have = new Set(["curl", "libfoo2", "iperf3"]);
  assert.deepEqual(L.missingPackages(["curl", "libfoo", "iperf", "nope"], have), ["iperf", "nope"]);
});

test("job key ignores order; old or bad saved jobs are dropped", () => {
  const sel = (added) => ({ version: "1", device: { target: "t", id: "i" }, added: new Set(added), removed: new Set() });
  assert.equal(L.jobKey(sel(["a", "b"])), L.jobKey(sel(["b", "a"])));
  const job = JSON.stringify({ hash: "ab1", key: "k", query: "q", time: 1000 });
  assert.equal(L.parseJob(job, 2000).hash, "ab1");
  assert.equal(L.parseJob(job, 1000 + 25 * 3600 * 1000), null);
  assert.equal(L.parseJob("junk", 0), null);
  assert.equal(L.parseJob(null, 0), null);
});

test("images are picked for what the router runs now", () => {
  const images = [{ type: "sysupgrade" }, { type: "factory" }, { type: "factory-eu" }];
  assert.equal(L.pickImages(images, "openwrt").main.length, 1);
  assert.equal(L.pickImages(images, "stock").main.length, 2);
  assert.equal(L.pickImages(images, "").main.length, 3);
  assert.equal(L.pickImages([{ type: "combined" }], "stock").main.length, 0);
});

test("checklist follows the chosen packages", () => {
  const ids = checklistFor(["luci-app-sqm"]).map((s) => s.id);
  assert.deepEqual(ids, ["password", "wifi", "time", "sqm"]);
  assert.match(checklistText("Demo", checklistFor([])), /1\. Set a router password/);
});

test("checklist refers only to catalog packages, with unique ids", () => {
  const known = new Set(PACKAGES.map((p) => p.id));
  for (const step of STEPS) for (const n of step.needs || []) assert.ok(known.has(n), n);
  assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length);
});

test("wiki link encodes the router name", () => {
  assert.ok(L.wikiUrl("A & B").includes("q=A%20%26%20B%20%40toh"));
});

test("quiz recommends each package once and only from the catalog", () => {
  const picks = recommend({ home: 0, vpn: 0 }).map((p) => p.id);
  assert.deepEqual(picks, ["luci-proto-wireguard", "luci-app-ddns", "luci-app-pbr"]);
  assert.deepEqual(recommend({}), []);
  const known = new Set(PACKAGES.map((p) => p.id));
  for (const q of QUESTIONS) for (const o of q.options) for (const p of o.picks) assert.ok(known.has(p.id), p.id);
});

test("progress rises through the queue and the build", () => {
  const at = (n) => L.progressPercent({ detail: "queued", queue_position: n }, 100);
  assert.ok(at(100) < at(50) && at(50) < at(1));
  assert.ok(at(1) < L.progressPercent({ detail: "started", imagebuilder_status: "building_image" }, 100));
});

test("jargon is marked once, as whole words only", () => {
  const terms = splitTerms("A VPN, another vpn, DNSSEC and dnsmasq-full.").filter((p) => p.term).map((p) => p.term);
  assert.deepEqual(terms, ["VPN", "DNSSEC"]);
  assert.ok(definition("vpn"));
  assert.equal(splitTerms("plain words").join(""), "plain words");
});

test("typed name ranks above an alias that only matches by id", () => {
  const devices = [{ title: "Belkin RT3200", id: "linksys_e8450", target: "a/b" }, { title: "Linksys E8450", id: "linksys_e8450", target: "a/b" }];
  assert.equal(L.searchDevices(devices, "linksys e8450")[0].title, "Linksys E8450");
});

test("chosen name survives a link, and reports carry the setup", () => {
  const s = L.encodeState({ device: { id: "i", target: "t", title: "Linksys E8450" }, added: new Set(), removed: new Set() });
  assert.equal(L.decodeState(s).name, "Linksys E8450");
  const url = new URL(L.reportUrl("https://x/?add=curl"));
  assert.ok(url.searchParams.get("body").includes("https://x/?add=curl"));
});

test("busy statuses are told apart from real failures", () => {
  assert.ok(L.isBusyStatus(503) && L.isBusyStatus(529));
  assert.ok(!L.isBusyStatus(404) && !L.isBusyStatus(422));
});
