// Pure functions, no DOM, so they can be tested with `node --test`.

export const EXTRA_DEFAULTS = ["luci", "luci-app-attendedsysupgrade"];

const PACKAGE_NAME = /^[A-Za-z0-9][\w.+-]*$/;
export const isPackageName = (s) => PACKAGE_NAME.test(s);

// Packages of which only one may be installed.
const GROUPS = {
  wpad: /^(wpad|hostapd)(-basic|-mesh|-mini)?(-(mbedtls|openssl|wolfssl))?$/,
  dnsmasq: /^dnsmasq(-dhcpv6|-full)?$/,
};

export function deviceTitle(t) {
  return t.title || [t.vendor, t.model, t.variant].filter(Boolean).join(" ");
}

export function flattenDevices(overview) {
  const devices = [];
  for (const profile of overview.profiles) {
    for (const t of profile.titles) {
      const title = deviceTitle(t);
      if (title) devices.push({ title, id: profile.id, target: profile.target });
    }
  }
  return devices.sort((a, b) => a.title.localeCompare(b.title));
}

export function searchDevices(devices, query, limit = 30) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const squash = (s) => s.toLowerCase().replace(/[\s_-]/g, "");
  return devices
    .filter((d) => {
      const hay = `${d.title} ${d.id} ${d.target}`.toLowerCase();
      return words.every((w) => hay.includes(w) || squash(hay).includes(squash(w)));
    })
    .slice(0, limit);
}

export function supportedVersions(list) {
  return list.filter((v) => {
    const m = /^(\d+)\.(\d+)\./.exec(v);
    return m && (Number(m[1]) > 24 || (m[1] === "24" && Number(m[2]) >= 10));
  });
}

/** Packages the stock image for this device contains, plus the dashboard. */
export function basePackages(targetInfo, deviceId) {
  const device = targetInfo.profiles[deviceId].device_packages || [];
  const all = [...(targetInfo.default_packages || []), ...device, ...EXTRA_DEFAULTS];
  const excluded = new Set(all.filter((n) => n.startsWith("-")).map((n) => n.slice(1)));
  return [...new Set(all)].filter((n) => !excluded.has(n));
}

/** The full list sent to the build server. */
export function finalPackages(base, added, removed) {
  const list = base.filter((n) => !removed.has(n));
  let result = list;
  for (const pkg of added) {
    for (const pattern of Object.values(GROUPS)) {
      if (pattern.test(pkg)) result = result.filter((n) => !pattern.test(n));
    }
  }
  return [...new Set([...result, ...added])];
}

export function buildRequest({ version, device, targetInfo, packages }) {
  return {
    profile: device.id,
    target: device.target,
    version,
    version_code: targetInfo.version_code,
    packages,
    diff_packages: true,
    client: "flash-o-matic/1",
  };
}

export function describeImage(image) {
  const type = image.type || "";
  if (type.includes("sysupgrade"))
    return "Use this if the router ALREADY runs OpenWrt.";
  if (type.includes("factory")) {
    const region = /-(us|eu)$/.exec(type);
    const note = region ? ` Only for ${region[1].toUpperCase()}-region hardware.` : "";
    return `Use this to install from the maker's original firmware.${note}`;
  }
  if ((image.name || "").includes("initramfs"))
    return "Temporary system for recovery or a first install step. Read your device's wiki page.";
  return "Special install file. Only use it if your device's wiki page asks for it.";
}

export function encodeState({ version, device, added, removed }) {
  const q = new URLSearchParams();
  if (version) q.set("version", version);
  if (device) {
    q.set("target", device.target);
    q.set("id", device.id);
  }
  if (added.size) q.set("add", [...added].join(","));
  if (removed.size) q.set("remove", [...removed].join(","));
  return q.toString();
}

export function decodeState(search) {
  const q = new URLSearchParams(search);
  const names = (key) =>
    new Set((q.get(key) || "").split(",").filter(isPackageName));
  return {
    version: q.get("version"),
    target: q.get("target"),
    id: q.get("id"),
    added: names("add"),
    removed: names("remove"),
  };
}
