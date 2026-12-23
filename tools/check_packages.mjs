// Fails if a curated package is missing from the current stable OpenWrt release.
// Usage: node tools/check_packages.mjs
import { PACKAGES } from "../js/catalog.js";
import { indexUrls, missingPackages } from "../js/logic.js";

const BASE = "https://downloads.openwrt.org";
// A few common architectures.
const DEVICES = [
  { id: "tplink_archer-c7-v2", target: "ath79/generic" },
  { id: "glinet_gl-mt3000", target: "mediatek/filogic" },
  { id: "linksys_e8450", target: "mediatek/mt7622" },
];

async function getJSON(url, optional) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 404 && optional) return null;
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

const { stable_version: version } = await getJSON(`${BASE}/.versions.json`);
let failed = false;
for (const device of DEVICES) {
  const info = await getJSON(`${BASE}/releases/${version}/targets/${device.target}/profiles.json`);
  if (!info.profiles[device.id]) {
    console.log(`${version} ${device.id}: device no longer listed`);
    failed = true;
    continue;
  }
  const lists = await Promise.all(indexUrls(BASE, version, device, info)
    .map(async ({ url, optional }) => Object.keys((await getJSON(url, optional))?.packages || {})));
  const missing = missingPackages(PACKAGES.map((p) => p.id), new Set(lists.flat()));
  console.log(`${version} ${device.id}: ${missing.length ? `missing ${missing.join(", ")}` : "all present"}`);
  failed ||= missing.length > 0;
}
process.exit(failed ? 1 : 0);
