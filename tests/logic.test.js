import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BUILTIN, CATEGORIES, PACKAGES, PRESETS } from "../js/catalog.js";
import * as L from "../js/logic.js";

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
