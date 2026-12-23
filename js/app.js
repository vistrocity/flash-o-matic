import { ASU_URL, DOWNLOADS_URL } from "./config.js";
import { BUILTIN, CATEGORIES, PACKAGES, PRESETS } from "./catalog.js";
import * as L from "./logic.js";
import { icon } from "./icons.js";
import { definition, splitTerms } from "./glossary.js";
import { checklistFor, checklistText } from "./checklist.js";
import { QUESTIONS, recommend } from "./quiz.js";

const $ = (sel) => document.querySelector(sel);
const PAGE_TITLE = document.title;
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
  // Package names installable on the selected router; null until known.
  available: null,
  availableFor: null,
  situation: "",
  built: null,
  // Short build status for the floating bar.
  buildNote: "",
  notify: false,
  quiz: null,
};
// Bumped whenever the selection changes, so late responses are ignored.
let loadTicket = 0;
let buildTicket = 0;
let tipScrollY = 0;

/** localStorage can be unavailable (private windows, blocked storage). */
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* not saved */ } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* nothing to do */ } },
};
const savedJob = () => L.parseJob(store.get("job"), Date.now());

/** Text with jargon turned into buttons that explain it. */
function gloss(text) {
  return splitTerms(text).map((part) => typeof part === "string" ? part :
    el("button", { type: "button", className: "term", onclick: (e) => showTip(e, part.term) }, part.term));
}

function showTip(event, term) {
  // Keep the click from ticking a surrounding card or checklist item.
  event.preventDefault();
  event.stopPropagation();
  const tip = $("#tip");
  tip.replaceChildren(el("strong", {}, term), el("span", {}, ` ${definition(term)}`));
  tip.showPopover?.();
  tipScrollY = scrollY;
  const box = event.target.getBoundingClientRect();
  const left = Math.max(8, Math.min(box.left, innerWidth - tip.offsetWidth - 8));
  const below = box.bottom + 6;
  tip.style.left = `${left}px`;
  tip.style.top = `${below + tip.offsetHeight > innerHeight ? box.top - tip.offsetHeight - 6 : below}px`;
}

async function share() {
  const withRouter = $("#share-router").checked;
  const query = L.encodeState(withRouter ? state : { added: state.added, removed: new Set() });
  const link = `${location.origin}${location.pathname}?${query}`;
  $("#share-link").value = link;
  $("#share-result").hidden = false;
  try {
    if (navigator.share) {
      await navigator.share({ title: "My Flash-O-Matic router setup", url: link });
      return;
    }
    await navigator.clipboard.writeText(link);
    $("#share-note").textContent = "Link copied.";
  } catch {
    // Sharing was cancelled or the clipboard is blocked: the link is on screen.
    $("#share-note").textContent = "Copy this link:";
  }
}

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

const RETRY_DELAYS = [1500, 3000, 6000];

/** Fetch JSON, quietly trying again while the server is busy or unreachable. */
async function getJSON(url) {
  for (let attempt = 0; ; attempt++) {
    let res = null;
    try {
      res = await fetch(url, { cache: "no-cache" });
      if (res.ok) {
        const data = await res.json();
        if (attempt) showError("");
        return data;
      }
    } catch { /* dropped connection or half-sent reply */ }
    const busy = !res || res.ok || L.isBusyStatus(res.status);
    if (!busy || attempt === RETRY_DELAYS.length) {
      throw Object.assign(new Error(`${url} answered ${res?.status ?? "nothing"}`), { busy });
    }
    showNotice("The OpenWrt server is busy. Trying again, please wait…");
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[attempt]));
  }
}

function showError(message) {
  const box = $("#error");
  box.className = "";
  box.textContent = message;
  box.hidden = !message;
}

/** A reassuring message, for trouble that is not the visitor's doing. */
function showNotice(...content) {
  const box = $("#error");
  box.className = "warn";
  box.replaceChildren(...content);
  box.hidden = false;
}

function showLoadError(what, err) {
  if (!err.busy) return showError(`${what} ${err.message}`);
  showNotice(
    el("strong", {}, "Don't worry, just refresh the page. "),
    "The OpenWrt server is busy right now. Nothing is wrong with your router or your choices. If it happens again, wait a minute first. ",
    el("button", { type: "button", onclick: () => location.reload() }, "Refresh now"));
}

const describe = (name) =>
  byId.get(name)?.what || BUILTIN[name] || state.titles?.[name] ||
  (name.startsWith("kmod-") ? "Hardware driver or kernel feature." : "System component.");

const basePackages = () =>
  state.targetInfo ? L.basePackages(state.targetInfo, state.device.id) : [];

const isSelected = (name) =>
  state.added.has(name) || (basePackages().includes(name) && !state.removed.has(name));

function toggle(name, on) {
  choose(name, on);
  selectionChanged();
}

function choose(name, on) {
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
}

function selectionChanged() {
  buildTicket++;
  $("#result").replaceChildren();
  state.built = null;
  setNote("");
  $("#build").disabled = !state.targetInfo;
  renderPresets();
  renderCatalog();
  renderSearch();
  renderReview();
  history.replaceState(null, "", `?${L.encodeState(state)}`);
  checkPackages();
  resumeBuild();
  renderSaved();
}

async function fetchAvailable(urls) {
  const lists = await Promise.all(urls.map(async ({ url, optional }) => {
    const res = await fetch(url);
    if (res.status === 404 && optional) return [];
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return Object.keys((await res.json()).packages);
  }));
  return new Set(lists.flat());
}

/** Load the package lists for this router, once, when there is something to check. */
function checkPackages() {
  const info = state.targetInfo;
  if (!info || !state.added.size) return Promise.resolve();
  if (state.availableFor?.info === info) return state.availableFor.done;
  state.available = null;
  const request = { info };
  state.availableFor = request;
  request.done = fetchAvailable(L.indexUrls(DOWNLOADS_URL, state.version, state.device, info))
    .then((set) => {
      if (state.availableFor !== request) return;
      state.available = set;
      renderReview();
    })
    .catch(() => {
      // The build server still checks names, so do not block on this.
      if (state.availableFor === request) state.availableFor = null;
    });
  return request.done;
}

const missing = () =>
  state.available && state.availableFor?.info === state.targetInfo
    ? L.missingPackages(state.added, state.available)
    : [];

function packageCard(pkg) {
  const checked = isSelected(pkg.id);
  return el("label", { className: checked ? "card on" : "card" },
    el("input", { type: "checkbox", checked, onchange: (e) => toggle(pkg.id, e.target.checked) }),
    el("span", { className: "body" },
      el("strong", {}, pkg.name),
      el("span", {}, ...gloss(pkg.what)),
      el("span", { className: "pick" }, el("b", {}, "Pick it if: "), ...gloss(pkg.pickIf)),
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
        el("span", { className: "chip" }, icon(cat.id)),
        el("span", { className: "label" }, el("strong", {}, cat.title), el("small", {}, cat.blurb)),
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
    }, el("span", { className: "chip" }, icon(preset.id)), el("strong", {}, preset.title), el("small", {}, preset.blurb));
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
    ? [...state.added].map((n) => {
        const item = chip(n, "Remove", () => toggle(n, false));
        if (missing().includes(n)) {
          item.firstChild.append(el("b", { className: "bad" }, ` Not available for this router in ${state.version}.`));
        }
        return item;
      })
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
  renderChecklist();
  renderBar();
  renderSteps();
}

/** Tick off the steps in the header tracker. */
function renderSteps() {
  const done = { find: Boolean(state.targetInfo), choose: state.added.size > 0, review: Boolean(state.built) };
  for (const [id, yes] of Object.entries(done)) {
    document.querySelector(`#steps a[href="#${id}"]`).classList.toggle("done", yes);
  }
}

/** The floating summary, shown while the main Build button is off screen. */
function renderBar() {
  const bar = $("#bar");
  const relevant = state.targetInfo || state.added.size;
  bar.hidden = !relevant || (state.buildVisible && Boolean(state.targetInfo));
  const n = state.added.size;
  $("#bar-text").textContent = [
    state.targetInfo ? routerName() : "No router chosen yet",
    state.buildNote || `${n} ${n === 1 ? "package" : "packages"} added`,
  ].join(" · ");
  $("#bar-build").textContent = !state.targetInfo ? "Choose router" : state.built ? "Get firmware" : "Build";
  $("#bar-build").disabled = Boolean(state.targetInfo) && !state.built && $("#build").disabled;
}

function setNote(note) {
  state.buildNote = note;
  if (!note) document.title = PAGE_TITLE;
  renderBar();
}

const scrollTo = (sel) => $(sel).scrollIntoView({ behavior: "smooth", block: "start" });

function renderQuiz() {
  const box = $("#quiz");
  const quiz = state.quiz;
  if (!quiz) {
    return box.replaceChildren(el("button", {
      type: "button", className: "primary",
      onclick: () => { state.quiz = { step: 0, answers: {} }; renderQuiz(); },
    }, "Help me choose"), el("span", { className: "hint" }, ` ${QUESTIONS.length} quick questions.`));
  }
  const go = (step) => {
    quiz.step = step;
    renderQuiz();
    box.querySelector("h3")?.focus({ preventScroll: true });
  };
  const close = () => { state.quiz = null; renderQuiz(); };
  const question = QUESTIONS[quiz.step];
  const back = quiz.step > 0 ? el("button", { type: "button", onclick: () => go(quiz.step - 1) }, "Back") : null;
  const stop = el("button", { type: "button", onclick: close }, "Close");
  if (question) {
    return box.replaceChildren(el("div", { className: "quiz" },
      el("p", { className: "hint" }, `Question ${quiz.step + 1} of ${QUESTIONS.length}`),
      el("progress", { max: QUESTIONS.length, value: quiz.step }),
      el("h3", { tabIndex: -1 }, ...gloss(question.ask)),
      el("div", { className: "answers" }, ...question.options.map((option, i) =>
        el("button", {
          type: "button",
          className: quiz.answers[question.id] === i ? "preset on" : "preset",
          onclick: () => { quiz.answers[question.id] = i; go(quiz.step + 1); },
        }, option.label))),
      el("p", {}, back || "", " ", stop)));
  }
  const picks = recommend(quiz.answers);
  box.replaceChildren(el("div", { className: "quiz" },
    el("h3", { tabIndex: -1 }, picks.length ? "Here is what we suggest" : "The standard setup suits you"),
    el("ul", { className: "list" }, ...picks.map((pk) =>
      el("li", {}, el("span", {}, el("strong", {}, byId.get(pk.id).name), ` because it ${pk.reason}.`)))),
    el("p", {},
      picks.length ? el("button", {
        type: "button", className: "primary",
        onclick: () => {
          picks.forEach((pk) => choose(pk.id, true));
          state.quiz = null;
          renderQuiz();
          selectionChanged();
          scrollTo("#review");
        },
      }, "Add these") : "",
      " ", back, " ", stop)));
}

function ticked() {
  try {
    const list = JSON.parse(store.get("ticks"));
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

const currentChecklist = () => checklistFor(L.finalPackages(basePackages(), state.added, state.removed));
const routerName = () => state.device?.title || state.device?.id;

function renderChecklist() {
  $("#after").hidden = !state.targetInfo;
  if (!state.targetInfo) return;
  const done = ticked();
  const steps = currentChecklist();
  const count = () => {
    $("#progress").textContent = `${steps.filter((s) => ticked().has(s.id)).length} of ${steps.length} done.`;
  };
  $("#checklist").replaceChildren(...steps.map((step) =>
    el("li", {}, el("label", {},
      el("input", {
        type: "checkbox",
        checked: done.has(step.id),
        onchange: (e) => {
          const next = ticked();
          if (e.target.checked) next.add(step.id);
          else next.delete(step.id);
          store.set("ticks", JSON.stringify([...next]));
          count();
        },
      }),
      el("span", {}, el("strong", {}, step.title), el("small", {}, ...gloss(step.how)))))));
  count();
}

function saveChecklist() {
  const url = URL.createObjectURL(new Blob([checklistText(routerName(), currentChecklist())], { type: "text/plain" }));
  el("a", { href: url, download: "after-flashing.txt" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  $("#stat-devices").textContent = state.devices.length.toLocaleString("en");
  $("#device-search").disabled = false;
  if (wanted) {
    const same = state.devices.filter((d) => d.id === wanted.id && d.target === wanted.target);
    const match = same.find((d) => d.title === wanted.title) || same[0];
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
    if (ticket === loadTicket) showLoadError("Could not load the router details.", err);
  }
}

function showDevice() {
  const box = $("#device-info");
  if (!state.targetInfo) return box.replaceChildren();
  const { device, targetInfo } = state;
  box.replaceChildren(
    el("p", {}, "✓ ", el("strong", {}, routerName()), ` (${device.target}), OpenWrt ${state.version}.`),
    el("p", {}, el("a", { href: L.wikiUrl(routerName()), target: "_blank", rel: "noopener" },
      "Find this router on the OpenWrt wiki"), " for install and recovery instructions."),
    el("details", {},
      el("summary", {}, "Just want the standard firmware, with no changes?"),
      imageList(targetInfo.profiles[device.id].images,
        `${state.imageBase}/releases/${state.version}/targets/${device.target}`),
      el("p", { className: "hint" }, "This is OpenWrt's own release image. None of your choices on this page are in it.")));
}

function imageItems(images, folder) {
  const rank = (i) => (i.type.includes("sysupgrade") ? 0 : i.type.includes("factory") ? 1 : 2);
  return el("ul", { className: "images" }, ...[...images].sort((a, b) => rank(a) - rank(b)).map((image) =>
    el("li", {},
      el("a", { className: "button", href: `${folder}/${encodeURIComponent(image.name)}` }, `Download ${image.type}`),
      el("span", {}, L.describeImage(image)),
      image.sha256 ? el("code", { className: "hash" }, `sha256 ${image.sha256}`) : null)));
}

const STEPS = {
  openwrt: [
    "In the router's dashboard, open System, then Backup / Flash Firmware, and download a backup.",
    "Under \"Flash new firmware image\", upload the sysupgrade file.",
    "Keeping settings is usually fine for updates within one release. When moving between major releases, read the release notes first.",
    "Wait a few minutes. Do not cut the power.",
  ],
  stock: [
    "Read your router's OpenWrt wiki page first. Some models need a different method.",
    "Connect your computer to the router with a network cable.",
    "Sign in to the maker's settings page, find \"Firmware update\", and upload the factory file.",
    "Wait a few minutes without cutting the power, then open http://192.168.1.1.",
    "Sign in as root and set a password straight away.",
  ],
};

/** Download buttons, filtered and explained for what the router runs now. */
function imageList(images, folder) {
  const { main, other } = L.pickImages(images, state.situation);
  const steps = STEPS[state.situation];
  if (!steps) {
    return el("div", {},
      el("p", { className: "hint" }, "Answer \"What is your router running now?\" in step 1 to see only the file you need."),
      imageItems(main, folder));
  }
  return el("div", {},
    main.length
      ? imageItems(main, folder)
      : el("p", { className: "warn" }, "This router has no file made for your case. Check its OpenWrt wiki page before using any file below."),
    main.length ? el("h4", {}, "How to install") : null,
    main.length ? el("ol", {}, ...steps.map((text) => el("li", {}, text))) : null,
    other.length ? el("details", {}, el("summary", {}, "Other files (not for your case)"), imageItems(other, folder)) : null);
}

function showResult() {
  if (!state.built) return;
  $("#result").replaceChildren(
    el("h3", {}, "Your firmware is ready"),
    imageList(state.built.images, state.built.folder));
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

const showStatus = (...children) => $("#result").replaceChildren(...children);
const statusLine = (text) => el("p", { className: "status" }, text);

/** Progress panel. Updated in place so its button keeps keyboard focus. */
function showProgress(text, percent) {
  if (!$("#wait")) {
    const canNotify = "Notification" in window && Notification.permission !== "denied";
    showStatus(el("div", { id: "wait" },
      el("progress", { max: 100 }),
      el("p", { className: "status" }),
      el("p", { className: "hint" }, "Building takes a few minutes, but when the server is busy the queue can take 15 minutes or more. You can close this page: come back in this browser to pick up where you left off."),
      canNotify ? el("button", { type: "button", id: "notify", onclick: askToNotify }, "Notify me when it is ready") : ""));
    showNotifyState();
  }
  $("#wait progress").value = percent;
  $("#wait .status").textContent = text;
}

async function askToNotify() {
  state.notify = (await Notification.requestPermission()) === "granted";
  showNotifyState();
}

function showNotifyState() {
  const button = $("#notify");
  if (!button || !state.notify) return;
  button.textContent = "We will notify you. Keep this tab open.";
  button.disabled = true;
}

/** Tell someone who has switched away that the wait is over. */
function announce(message) {
  setNote(message);
  document.title = `${message} · Flash-O-Matic`;
  if (!state.notify || Notification.permission !== "granted") return;
  try {
    new Notification("Flash-O-Matic", { body: `${message}: ${routerName()}` });
  } catch { /* some phones only allow notifications from installed apps */ }
}

/** Follow one build until it finishes, fails or the selection changes. */
async function followBuild(ticket, res) {
  let errors = 0;
  let firstPosition = 0;
  let waited = false;
  let hash = savedJob()?.hash;
  for (;;) {
    let data = null;
    try {
      data = await res.json();
    } catch { /* an error page instead of JSON */ }
    if (ticket !== buildTicket) return;
    if (data && (res.status === 200 || res.status === 202) && data.request_hash) {
      hash = data.request_hash;
      const earlier = savedJob();
      store.set("job", JSON.stringify({
        hash, key: L.jobKey(state), query: L.encodeState(state),
        title: state.device.title || state.device.id,
        time: earlier?.hash === hash ? earlier.time : Date.now(),
      }));
    }
    if (res.status === 200 && data) {
      state.built = { images: data.images, folder: `${ASU_URL}/store/${data.bin_dir}` };
      showResult();
      renderSteps();
      // Only announce a build someone actually had to wait for.
      if (waited) announce("Firmware ready");
      else setNote("Firmware ready");
      break;
    }
    if (res.status === 202 && data) {
      errors = 0;
      waited = true;
      firstPosition ||= data.queue_position || 0;
      const stage = data.imagebuilder_status || data.detail;
      const position = data.queue_position ? ` (position ${data.queue_position})` : "";
      showProgress(`${STAGES[stage] || "Working"}…${position}`, L.progressPercent(data, firstPosition));
      setNote(data.queue_position ? `In queue, position ${data.queue_position}` : "Building");
    } else if (res.status === 404) {
      store.remove("job");
      showStatus(statusLine("The server no longer has this build. Press Build to start it again."));
      setNote("");
      break;
    } else if (hash && L.isBusyStatus(res.status) && !data?.stderr && ++errors < 5) {
      // A passing server hiccup: ask again.
    } else if (L.isBusyStatus(res.status) && !data?.stderr) {
      showStatus(el("p", { className: "warn" }, `Don't worry, the OpenWrt build server is just busy. ${hash ? "Refresh the page to check on your build." : "Wait a minute, then press Build again."}`));
      setNote("Server busy");
      break;
    } else {
      store.remove("job");
      showStatus(
        el("p", { className: "status bad" }, `The build failed: ${data?.detail || res.status}`),
        el("p", { className: "hint" }, "A common cause is too many packages for your router's storage. Remove large ones and try again."),
        data?.stderr ? el("details", {}, el("summary", {}, "Technical log"), el("pre", {}, data.stderr)) : "");
      announce("Build failed");
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
    if (ticket !== buildTicket) return;
    res = await fetch(`${ASU_URL}/api/v1/build/${encodeURIComponent(hash)}`, { cache: "no-cache" });
    if (ticket !== buildTicket) return;
  }
  renderSaved();
  $("#build").disabled = false;
  renderBar();
}

function connectionLost(ticket) {
  if (ticket !== buildTicket) return;
  showStatus(el("p", { className: "warn" }, "Don't worry, the build server did not answer. It is probably busy. Refresh the page, or press Build to try again."));
  $("#build").disabled = false;
  setNote("");
}

async function build(skipCheck) {
  const ticket = ++buildTicket;
  state.built = null;
  $("#build").disabled = true;
  if (!skipCheck) {
    showStatus(statusLine("Checking that your packages exist for this router…"));
    await checkPackages();
    if (ticket !== buildTicket) return;
    const names = missing();
    if (names.length) {
      showStatus(
        el("p", { className: "status bad" }, `Not available for this router in ${state.version}: ${names.join(", ")}`),
        el("button", { type: "button", onclick: () => names.forEach((n) => toggle(n, false)) }, "Remove them"),
        " ",
        el("button", { type: "button", onclick: () => build(true) }, "Build anyway"));
      $("#build").disabled = false;
      setNote("Some packages are not available");
      return;
    }
  }
  const body = L.buildRequest({
    version: state.version,
    device: state.device,
    targetInfo: state.targetInfo,
    packages: L.finalPackages(basePackages(), state.added, state.removed),
  });
  showStatus(statusLine("Sending your choices to the OpenWrt build server…"));
  try {
    store.remove("job");
    const res = await fetch(`${ASU_URL}/api/v1/build`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    await followBuild(ticket, res);
  } catch (err) {
    connectionLost(ticket);
  }
}

/** If the current choices have a saved build, show its progress or result. */
async function resumeBuild() {
  const job = savedJob();
  if (!job || !state.targetInfo || job.key !== L.jobKey(state)) return;
  const ticket = ++buildTicket;
  $("#build").disabled = true;
  showStatus(statusLine("Picking up your earlier build…"));
  try {
    const res = await fetch(`${ASU_URL}/api/v1/build/${encodeURIComponent(job.hash)}`, { cache: "no-cache" });
    await followBuild(ticket, res);
  } catch (err) {
    connectionLost(ticket);
  }
}

/** Offer a way back to a saved build for a different selection. */
function renderSaved() {
  const job = savedJob();
  const box = $("#saved");
  // Wait until the router is loaded, so a matching job is not offered twice.
  box.hidden = !job || (state.device && !state.targetInfo) || job.key === L.jobKey(state);
  if (box.hidden) return box.replaceChildren();
  box.replaceChildren(
    el("span", {}, `You have an earlier build for ${job.title}. `),
    el("button", { type: "button", onclick: () => { location.search = job.query; } }, "Go back to it"),
    " ",
    el("button", { type: "button", onclick: () => { store.remove("job"); renderSaved(); } }, "Forget it"));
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
  $("#build").addEventListener("click", () => build(false));
  $("#share").addEventListener("click", share);
  // Filled in at the moment of clicking, so it matches the current choices.
  $("#report").addEventListener("click", (e) => { e.currentTarget.href = L.reportUrl(location.href); });
  // The banner button opens the quiz as well as scrolling to it.
  $("#hero-quiz").addEventListener("click", () => {
    state.quiz ||= { step: 0, answers: {} };
    renderQuiz();
  });
  // Explain jargon in the fixed text too.
  for (const node of document.querySelectorAll("[data-gloss]")) node.replaceChildren(...gloss(node.textContent));
  addEventListener("scroll", () => {
    // Ignore the small movement of a scroll that was still settling.
    if (Math.abs(scrollY - tipScrollY) > 80 && $("#tip").matches(":popover-open")) $("#tip").hidePopover();
  }, { passive: true });
  $("#bar-list").addEventListener("click", () => scrollTo("#review"));
  $("#bar-build").addEventListener("click", () => {
    if (!state.targetInfo) return scrollTo("#find");
    scrollTo(state.built ? "#result" : "#review");
    if (!state.built) build(false);
  });
  new IntersectionObserver(([entry]) => {
    state.buildVisible = entry.isIntersecting;
    renderBar();
  }).observe($("#build"));
  renderQuiz();
  $("#save-checklist").addEventListener("click", saveChecklist);
  $("#reset-checklist").addEventListener("click", () => {
    store.remove("ticks");
    renderChecklist();
  });
  state.situation = store.get("situation") || "";
  for (const radio of document.querySelectorAll("input[name=situation]")) {
    radio.checked = radio.value === state.situation;
    radio.addEventListener("change", () => {
      state.situation = radio.value;
      store.set("situation", radio.value);
      showDevice();
      showResult();
    });
  }
  $("#copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("#package-list").value);
    $("#copy").textContent = "Copied";
  });
  $("#version").addEventListener("change", (e) => {
    showError("");
    loadVersion(e.target.value).catch((err) => showLoadError("Could not load that version.", err));
  });

  renderPresets();
  renderCatalog();
  renderReview();
  renderSaved();

  // Optional: descriptions for the full package search.
  getJSON("data/titles.json").then((titles) => {
    state.titles = titles;
    $("#stat-packages").textContent = Object.keys(titles).length.toLocaleString("en");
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
    if (saved.id && saved.target) state.device = { id: saved.id, target: saved.target, title: saved.name };
    await loadVersion(version);
  } catch (err) {
    showLoadError("Could not load the router list.", err);
  }
}

init();
