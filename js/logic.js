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
  const matches = (text) => {
    const hay = text.toLowerCase();
    return words.every((w) => hay.includes(w) || squash(hay).includes(squash(w)));
  };
  return devices
    .filter((d) => matches(`${d.title} ${d.id} ${d.target}`))
    .sort((a, b) => Number(matches(b.title)) - Number(matches(a.title)))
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
    // One build can be sold under several names; remember the one chosen.
    if (device.title) q.set("name", device.title);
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
    name: q.get("name"),
    added: names("add"),
    removed: names("remove"),
  };
}

/** Index files listing every installable package for one router. */
export function indexUrls(base, version, device, info) {
  const release = `${base}/releases/${version}`;
  const kernel = info.linux_kernel;
  const feed = (name, optional) => ({ url: `${release}/packages/${info.arch_packages}/${name}/index.json`, optional });
  return [
    feed("base"), feed("luci"), feed("packages"),
    feed("routing", true), feed("telephony", true), feed("video", true),
    { url: `${release}/targets/${device.target}/packages/index.json` },
    { url: `${release}/targets/${device.target}/kmods/${kernel.version}-${kernel.release}-${kernel.vermagic}/index.json` },
  ];
}

/** Added packages that are in none of the indexes. */
export function missingPackages(added, available) {
  const names = [...available];
  // Libraries are indexed with a version suffix, e.g. libfoo -> libfoo2.
  const has = (n) => available.has(n) ||
    (n.startsWith("lib") && names.some((a) => a.startsWith(n) && /^[\d.-]+$/.test(a.slice(n.length))));
  return [...added].filter((n) => !has(n));
}

/** Identifies one exact build, whatever order the choices were made in. */
export function jobKey({ version, device, added, removed }) {
  return [version, device?.target, device?.id, [...added].sort().join(","), [...removed].sort().join(",")].join("|");
}

// The build server does not keep results forever.
const JOB_MAX_AGE = 24 * 60 * 60 * 1000;

export function parseJob(text, now) {
  try {
    const job = JSON.parse(text);
    const ok = /^\w+$/.test(job.hash) && typeof job.key === "string" &&
      typeof job.query === "string" && now - job.time < JOB_MAX_AGE;
    return ok ? job : null;
  } catch {
    return null;
  }
}

/** Split images into those that suit what the router runs now, and the rest. */
export function pickImages(images, situation) {
  const fits = {
    openwrt: (i) => i.type.includes("sysupgrade"),
    stock: (i) => i.type.startsWith("factory"),
  }[situation];
  if (!fits) return { main: images, other: [] };
  return { main: images.filter(fits), other: images.filter((i) => !fits(i)) };
}

/** Search of OpenWrt's table of hardware, as the official firmware selector does. */
export function wikiUrl(title) {
  return `https://openwrt.org/start?do=search&id=toh&q=${encodeURIComponent(title)}%20%40toh`;
}

const STAGE_PERCENT = {
  init: 60, started: 60, container_setup: 63, download_imagebuilder: 68, validate_revision: 72,
  validate_manifest: 75, unpack_imagebuilder: 80, calculate_packages_hash: 85, building_image: 90,
};

/** Rough progress: the queue fills the first 60%, building the rest. */
export function progressPercent(data, firstPosition) {
  const stage = data.imagebuilder_status || data.detail;
  if (stage === "queued") {
    const position = data.queue_position || 0;
    return firstPosition > 0 ? Math.round(5 + 50 * Math.max(0, 1 - position / firstPosition)) : 5;
  }
  return STAGE_PERCENT[stage] || 60;
}

export const ISSUES_URL = "https://github.com/vistrocity/flash-o-matic/issues/new";

/** A pre-filled problem report. The visitor reads and submits it on GitHub. */
export function reportUrl(setupLink) {
  const body = `**What happened?**\n\n\n**What did you expect?**\n\n\n**Setup link** (your router and package choices)\n${setupLink}\n`;
  return `${ISSUES_URL}?${new URLSearchParams({ body })}`;
}

/** Statuses that mean "overloaded, try later" rather than "something is wrong". */
export const isBusyStatus = (status) => [429, 500, 502, 503, 504, 529].includes(status);
