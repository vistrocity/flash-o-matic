import { ASU_URL, DOWNLOADS_URL } from "./config.js";
import { BUILTIN, CATEGORIES, PACKAGES, PRESETS } from "./catalog.js";
import * as L from "./logic.js";

const $ = (sel) => document.querySelector(sel);
const byId = new Map(PACKAGES.map((p) => [p.id, p]));
const state = {
  version: null,
  devices: [],
  device: null,
  targetInfo: null,
  imageBase: DOWNLOADS_URL,
  added: new Set(),
  removed: new Set(),
  titles: null,
};
// Bumped whenever the selection changes, so late responses are ignored.
let loadTicket = 0;
let buildTicket = 0;

/** Create an element. Text is always inserted as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

async function getJSON(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

function showError(message) {
  const box = $("#error");
  box.textContent = message;
  box.hidden = !message;
}

const describe = (name) =>
  byId.get(name)?.what || BUILTIN[name] || state.titles?.[name] ||
  (name.startsWith("kmod-") ? "Hardware driver or kernel feature." : "System component.");

const basePackages = () =>
  state.targetInfo ? L.basePackages(state.targetInfo, state.device.id) : [];

const isSelected = (name) =>
  state.added.has(name) || (basePackages().includes(name) && !state.removed.has(name));

function toggle(name, on) {
  const inBase = basePackages().includes(name);
  if (on) {
    state.removed.delete(name);
    if (!inBase) {
      const group = byId.get(name)?.group;
      if (group) {
        for (const other of PACKAGES) if (other.group === group) state.added.delete(other.id);
      }
      state.added.add(name);
    }
  } else {
    state.added.delete(name);
    if (inBase) state.removed.add(name);
  }
  selectionChanged();
}

function selectionChanged() {
  buildTicket++;
  $("#result").replaceChildren();
  $("#build").disabled = !state.targetInfo;
  renderPresets();
  renderCatalog();
  renderSearch();
  renderReview();
  history.replaceState(null, "", `?${L.encodeState(state)}`);
}

function packageCard(pkg) {
  const checked = isSelected(pkg.id);
  return el("label", { className: checked ? "card on" : "card" },
    el("input", { type: "checkbox", checked, onchange: (e) => toggle(pkg.id, e.target.checked) }),
    el("span", { className: "body" },
      el("strong", {}, pkg.name),
      el("span", {}, pkg.what),
      el("span", { className: "pick" }, el("b", {}, "Pick it if: "), pkg.pickIf),
      el("span", { className: "meta" },
        el("code", {}, pkg.id),
        el("span", { className: `size ${pkg.size}` }, `${pkg.size} size`),
        basePackages().includes(pkg.id) ? el("span", { className: "tag" }, "included by default") : null)));
}

function renderCatalog() {
  const open = new Set([...document.querySelectorAll("#catalog details[open]")].map((d) => d.dataset.id));
  const focused = document.activeElement?.closest("#catalog .card")?.querySelector("code").textContent;
  $("#catalog").replaceChildren(...CATEGORIES.map((cat) => {
    const items = PACKAGES.filter((p) => p.category === cat.id);
    const count = items.filter((p) => isSelected(p.id)).length;
    return el("details", { "data-id": cat.id, open: open.has(cat.id) },
      el("summary", {},
        el("span", {}, el("strong", {}, cat.title), el("small", {}, cat.blurb)),
        count ? el("span", { className: "badge" }, `${count} selected`) : null),
      el("div", { className: "cards" }, ...items.map(packageCard)));
  }));
  if (focused) {
    [...document.querySelectorAll("#catalog .card")]
      .find((c) => c.querySelector("code").textContent === focused)
      ?.querySelector("input").focus({ preventScroll: true });
  }
}

function renderPresets() {
  $("#presets").replaceChildren(...PRESETS.map((preset) => {
    const active = preset.packages.every(isSelected);
    return el("button", {
      type: "button",
      className: active ? "preset on" : "preset",
      "aria-pressed": String(active),
      onclick: () => preset.packages.forEach((name) => toggle(name, !active)),
    }, el("strong", {}, preset.title), el("small", {}, preset.blurb));
  }));
}

function renderSearch() {
  const query = $("#pkg-search").value.trim().toLowerCase();
  const box = $("#pkg-results");
  if (query.length < 2 || !state.titles) return box.replaceChildren();
  const names = Object.keys(state.titles)
    .filter((n) => n.toLowerCase().includes(query) || state.titles[n].toLowerCase().includes(query))
    .sort((a, b) => Number(!a.startsWith(query)) - Number(!b.startsWith(query)) || a.localeCompare(b))
    .slice(0, 25);
  const exact = $("#pkg-search").value.trim();
  if (L.isPackageName(exact) && !names.includes(exact)) names.push(exact);
  box.replaceChildren(...names.map((name) =>
    el("li", {},
      el("span", {}, el("code", {}, name), " ", state.titles[name] || byId.get(name)?.what || "Not in our list. Add it only if you know the exact name."),
      el("button", { type: "button", onclick: () => toggle(name, !isSelected(name)) },
        isSelected(name) ? "Remove" : "Add"))));
}

function chip(name, label, onclick) {
  return el("li", {},
    el("span", {}, el("code", {}, name), " ", describe(name)),
    el("button", { type: "button", onclick }, label));
}

function renderReview() {
  const base = basePackages();
  const final = L.finalPackages(base, state.added, state.removed);
  $("#added").replaceChildren(...(state.added.size
    ? [...state.added].map((n) => chip(n, "Remove", () => toggle(n, false)))
    : [el("li", {}, "Nothing extra yet.")]));
  $("#included").replaceChildren(...base.map((n) =>
    final.includes(n)
      ? chip(n, "Remove", () => toggle(n, false))
      : el("li", { className: "gone" },
          el("span", {}, el("code", {}, n), " will be left out."),
          state.removed.has(n)
            ? el("button", { type: "button", onclick: () => toggle(n, true) }, "Restore")
            : el("span", {}, "Replaced by your choice"))));
  $("#count").textContent = state.targetInfo
    ? `${final.length} packages in total, ${state.added.size} added by you.`
    : "Choose your router first.";
  $("#risk").hidden = state.removed.size === 0;
  $("#package-list").value = state.targetInfo ? final.join(" ") : "";
}

async function loadVersion(version) {
  const ticket = ++loadTicket;
  const wanted = state.device;
  state.version = version;
  state.devices = [];
  state.device = null;
  state.targetInfo = null;
  $("#device-search").disabled = true;
  showDevice();
  selectionChanged();
  const overview = await getJSON(`${DOWNLOADS_URL}/releases/${version}/.overview.json`);
  if (ticket !== loadTicket) return;
  state.devices = L.flattenDevices(overview);
  $("#device-search").disabled = false;
  if (wanted) {
    const match = state.devices.find((d) => d.id === wanted.id && d.target === wanted.target);
    if (match) await selectDevice(match);
    else showError(`${wanted.title || wanted.id} is not available in ${version}.`);
  }
}

async function selectDevice(device) {
  const ticket = ++loadTicket;
  showError("");
  state.device = device;
  state.targetInfo = null;
  $("#device-results").replaceChildren();
  $("#device-search").value = device.title;
  showDevice();
  selectionChanged();
  try {
    const info = await getJSON(`${DOWNLOADS_URL}/releases/${state.version}/targets/${device.target}/profiles.json`);
    if (ticket !== loadTicket) return;
    if (!info.profiles[device.id]) throw new Error("This device is missing from the release.");
    state.targetInfo = info;
    showDevice();
    selectionChanged();
  } catch (err) {
    if (ticket === loadTicket) showError(`Could not load the router details. ${err.message}`);
  }
}

function showDevice() {
  const box = $("#device-info");
  if (!state.targetInfo) return box.replaceChildren();
  const { device, targetInfo } = state;
  box.replaceChildren(
    el("p", {}, "✓ ", el("strong", {}, device.title), ` (${device.target}), OpenWrt ${state.version}.`),
    el("details", {},
      el("summary", {}, "Just want the standard firmware, with no changes?"),
      imageList(targetInfo.profiles[device.id].images,
        `${state.imageBase}/releases/${state.version}/targets/${device.target}`),
      el("p", { className: "hint" }, "This is OpenWrt's own release image. None of your choices on this page are in it.")));
}

function imageList(images, folder) {
  const rank = (i) => (i.type.includes("sysupgrade") ? 0 : i.type.includes("factory") ? 1 : 2);
  return el("ul", { className: "images" }, ...[...images].sort((a, b) => rank(a) - rank(b)).map((image) =>
    el("li", {},
      el("a", { className: "button", href: `${folder}/${encodeURIComponent(image.name)}` }, `Download ${image.type}`),
      el("span", {}, L.describeImage(image)),
      image.sha256 ? el("code", { className: "hash" }, `sha256 ${image.sha256}`) : null)));
}

const STAGES = {
  queued: "Waiting in line",
  init: "Starting",
  started: "Starting",
  container_setup: "Preparing the build machine",
  download_imagebuilder: "Downloading build tools",
  validate_revision: "Checking the version",
  validate_manifest: "Checking your packages",
  unpack_imagebuilder: "Unpacking build tools",
  calculate_packages_hash: "Sorting out dependencies",
  building_image: "Building your firmware",
};

async function build() {
  const ticket = ++buildTicket;
  const result = $("#result");
  const status = (text) => result.replaceChildren(el("p", { className: "status" }, text));
  const body = L.buildRequest({
    version: state.version,
    device: state.device,
    targetInfo: state.targetInfo,
    packages: L.finalPackages(basePackages(), state.added, state.removed),
  });
  $("#build").disabled = true;
  status("Sending your choices to the OpenWrt build server…");
  try {
    let res = await fetch(`${ASU_URL}/api/v1/build`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    for (;;) {
      const data = await res.json();
      if (ticket !== buildTicket) return;
      if (res.status === 200) {
        result.replaceChildren(
          el("h3", {}, "Your firmware is ready"),
          imageList(data.images, `${ASU_URL}/store/${data.bin_dir}`));
        break;
      }
      if (res.status !== 202) {
        result.replaceChildren(
          el("p", { className: "status bad" }, `The build failed: ${data.detail || res.status}`),
          el("p", { className: "hint" }, "A common cause is too many packages for your router's storage. Remove large ones and try again."),
          data.stderr ? el("details", {}, el("summary", {}, "Technical log"), el("pre", {}, data.stderr)) : null);
        break;
      }
      const stage = data.imagebuilder_status || data.detail;
      status(`${STAGES[stage] || "Working"}…${data.queue_position ? ` (position ${data.queue_position})` : ""} Building takes a few minutes, but when the server is busy the queue can take 15 minutes or more. If you close this page, come back through the same link and press Build again.`);
      await new Promise((resolve) => setTimeout(resolve, 5000));
      if (ticket !== buildTicket) return;
      res = await fetch(`${ASU_URL}/api/v1/build/${encodeURIComponent(data.request_hash)}`, { cache: "no-cache" });
    }
  } catch (err) {
    if (ticket !== buildTicket) return;
    status(`Could not reach the build server. ${err.message}`);
  }
  $("#build").disabled = false;
}

async function init() {
  const saved = L.decodeState(location.search);
  state.added = saved.added;
  state.removed = saved.removed;

  $("#device-search").addEventListener("input", (e) => {
    $("#device-results").replaceChildren(...L.searchDevices(state.devices, e.target.value).map((d) =>
      el("li", {}, el("button", { type: "button", onclick: () => selectDevice(d) },
        d.title, el("small", {}, d.target)))));
  });
  $("#pkg-search").addEventListener("input", renderSearch);
  $("#build").addEventListener("click", build);
  $("#copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("#package-list").value);
    $("#copy").textContent = "Copied";
  });
  $("#version").addEventListener("change", (e) => {
    showError("");
    loadVersion(e.target.value).catch((err) => showError(err.message));
  });

  renderPresets();
  renderCatalog();
  renderReview();

  // Optional: descriptions for the full package search.
  getJSON("data/titles.json").then((titles) => {
    state.titles = titles;
    renderSearch();
    renderReview();
  }).catch(() => {});

  try {
    const info = await getJSON(`${DOWNLOADS_URL}/.versions.json`);
    const versions = L.supportedVersions(info.versions_list);
    state.imageBase = info.image_url_override || DOWNLOADS_URL;
    const version = versions.includes(saved.version) ? saved.version : info.stable_version;
    $("#version").replaceChildren(...versions.map((v) =>
      el("option", { value: v, selected: v === version },
        v === info.stable_version ? `${v} (recommended)` : v)));
    if (saved.id && saved.target) state.device = { id: saved.id, target: saved.target };
    await loadVersion(version);
  } catch (err) {
    showError(`Could not reach the OpenWrt download server, so routers cannot be listed. Check your connection and reload. ${err.message}`);
  }
}

init();
