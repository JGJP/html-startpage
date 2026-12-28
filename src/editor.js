import { ConfigError, isValidTimeZone, parseFiles, parseYaml, toYaml } from "./config.js";
import { HOST_PERMISSION } from "./favicon.js";
import { isImageIcon, originOf } from "./render.js";
import { loadConfig, loadFavicons, saveConfig, updateFavicons } from "./store.js";

const $ = (id) => document.getElementById(id);
const formEl = $("form");
const yamlEl = $("yaml");
const yamlText = $("yamltext");
const statusEl = $("status");

let cfg = await loadConfig();
let favicons = await loadFavicons();
let view = "form";
let dirty = false;

for (const tz of Intl.supportedValuesOf("timeZone")) $("tzs").append(new Option(tz));
renderForm();

function status(msg, { error = false } = {}) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", error);
  statusEl.classList.toggle("dirty", dirty && !error);
}

function touch() {
  dirty = true;
  status("unsaved changes");
}

// --- form ---

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== "list") e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...children.filter((c) => c != null));
  return e;
}

// A text input bound to obj[key]; edits update the model without re-rendering.
function field(obj, key, props = {}) {
  return el("input", {
    value: obj[key] ?? "",
    ...props,
    oninput: (e) => {
      obj[key] = e.target.value;
      props.onchanged?.(e.target);
      touch();
    },
  });
}

function hourField(obj, key, label) {
  return el("input", {
    type: "number",
    min: 0,
    max: 24,
    value: obj[key],
    className: "hour",
    title: label,
    "aria-label": label,
    oninput: (e) => {
      obj[key] = Math.max(0, Math.min(24, parseInt(e.target.value, 10) || 0));
      touch();
    },
  });
}

// ↑ ↓ ✕ controls for item `i` of `arr`.
function controls(arr, i, what, isEmpty = () => true) {
  const move = (d) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    touch();
    renderForm();
  };
  return [
    el("button", { type: "button", className: "icon", title: `move ${what} up`, onclick: () => move(-1) }, "↑"),
    el("button", { type: "button", className: "icon", title: `move ${what} down`, onclick: () => move(1) }, "↓"),
    el(
      "button",
      {
        type: "button",
        className: "icon danger",
        title: `remove ${what}`,
        onclick: () => {
          if (!isEmpty() && !confirm(`Remove this ${what} and everything in it?`)) return;
          arr.splice(i, 1);
          touch();
          renderForm();
        },
      },
      "✕",
    ),
  ];
}

function addButton(label, onclick) {
  return el("button", { type: "button", className: "add", onclick: () => (onclick(), touch(), renderForm()) }, `+ ${label}`);
}

function iconPreview(link) {
  const slot = el("span", { className: "slot" });
  const update = () => {
    slot.replaceChildren();
    if (link.icon) slot.append(isImageIcon(link.icon) ? el("img", { src: link.icon, alt: "" }) : link.icon);
    else if (favicons[originOf(link.url)]) slot.append(el("img", { src: favicons[originOf(link.url)], alt: "" }));
  };
  update();
  return [slot, update];
}

function renderForm() {
  const scroll = window.scrollY;
  formEl.replaceChildren(settingsSection(), clocksSection(), workspacesSection());
  window.scrollTo(0, scroll);
}

function settingsSection() {
  return el(
    "div",
    {},
    el("h2", {}, "settings"),
    el(
      "div",
      { className: "card" },
      el("div", { className: "row" }, el("label", { htmlFor: "lang" }, "language"), field(cfg, "lang", { id: "lang", size: 6 })),
      el(
        "div",
        { className: "row" },
        el("input", {
          type: "checkbox",
          id: "background",
          checked: cfg.background,
          onchange: (e) => {
            cfg.background = e.target.checked;
            touch();
          },
        }),
        el("label", { htmlFor: "background" }, "rotating photo background (loads images from Unsplash)"),
      ),
    ),
  );
}

function clocksSection() {
  return el(
    "div",
    {},
    el("h2", {}, "world clock"),
    el("p", { className: "hint" }, "One row per city, ordered by UTC offset. Working hours are an inclusive 24-hour range; outside them the row turns red."),
    el(
      "div",
      { className: "card" },
      ...cfg.clocks.map((c, i) =>
        el(
          "div",
          { className: "row" },
          field(c, "tz", {
            className: "clk-tz",
            placeholder: "Area/City",
            list: "tzs",
            "aria-label": "time zone",
            onchanged: (input) => input.setCustomValidity(isValidTimeZone(input.value) ? "" : "unknown time zone"),
          }),
          field(c, "label", { className: "clk-label", placeholder: "label", "aria-label": "label" }),
          el("label", {}, "work"),
          hourField(c, "start", "work start hour"),
          "–",
          hourField(c, "end", "work end hour"),
          ...controls(cfg.clocks, i, "clock"),
        ),
      ),
      addButton("clock", () => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        cfg.clocks.push({ tz, label: tz.replace(/^.*\//, "").replace(/_/g, " "), start: 9, end: 17 });
      }),
    ),
  );
}

function workspacesSection() {
  return el(
    "div",
    {},
    el("h2", {}, "workspaces"),
    el("p", { className: "hint" }, "Each workspace is its own page; ← → switch between them. An icon may be an image URL / data: URI or a text glyph; leave it empty to use the site's favicon."),
    ...cfg.workspaces.map((ws, wi) =>
      el(
        "div",
        { className: "card" },
        el(
          "div",
          { className: "row" },
          field(ws, "title", { className: "grow ws-title", placeholder: "workspace title", "aria-label": "workspace title" }),
          ...controls(cfg.workspaces, wi, "workspace", () => !ws.groups.length),
        ),
        ...ws.groups.map((g, gi) =>
          el(
            "div",
            { className: "card" },
            el(
              "div",
              { className: "row" },
              field(g, "title", { className: "grow", placeholder: "group title", "aria-label": "group title" }),
              ...controls(ws.groups, gi, "group", () => !g.links.length),
            ),
            ...g.links.map((l, li) => linkRow(g, l, li)),
            addButton("link", () => g.links.push({ name: "", url: "https://" })),
          ),
        ),
        addButton("group", () => ws.groups.push({ title: "", links: [] })),
      ),
    ),
    addButton("workspace", () => cfg.workspaces.push({ title: "", groups: [] })),
  );
}

function linkRow(group, link, i) {
  const [preview, update] = iconPreview(link);
  return el(
    "div",
    { className: "row" },
    preview,
    field(link, "name", { className: "link-name", placeholder: "name", "aria-label": "link name" }),
    field(link, "url", { className: "grow", type: "url", placeholder: "https://", "aria-label": "link url", onchanged: update }),
    field(link, "icon", { className: "link-icon", placeholder: "icon", "aria-label": "icon (optional)", onchanged: update }),
    ...controls(group.links, i, "link"),
  );
}

// --- views ---

// Normalizes and validates the current model (form) or text (yaml).
function current() {
  return parseYaml(view === "yaml" ? yamlText.value : toYaml(cfg));
}

function switchView(next) {
  if (next === view) return;
  try {
    if (next === "yaml") yamlText.value = toYaml(cfg);
    else cfg = parseYaml(yamlText.value);
  } catch (e) {
    return fail(e);
  }
  view = next;
  formEl.hidden = view !== "form";
  yamlEl.hidden = view !== "yaml";
  if (view === "form") renderForm();
  for (const b of document.querySelectorAll(".tabs button")) b.classList.toggle("on", b.dataset.view === view);
  if (!dirty) status("");
}

function fail(e) {
  if (!(e instanceof ConfigError)) console.error(e);
  status(e.message, { error: true });
  return false;
}

async function save() {
  let next;
  try {
    next = current();
  } catch (e) {
    return fail(e);
  }
  if (!next.workspaces.length) return fail(new ConfigError("add at least one workspace"));
  cfg = next;
  await saveConfig(cfg);
  dirty = false;
  if (view === "yaml") yamlText.value = toYaml(cfg);
  else renderForm();
  status("saved");
  return true;
}

async function fetchFavicons(refetch) {
  // Must be requested synchronously in the click handler (user gesture).
  const granted = browser.permissions.request(HOST_PERMISSION);
  if (!(await granted)) return status("favicons need permission to contact the linked sites", { error: true });
  if (!(await save())) return;
  status("fetching favicons…");
  const n = await updateFavicons(cfg, { refetch, onProgress: (done, total) => status(`fetching favicons… ${done}/${total}`) });
  favicons = await loadFavicons();
  if (view === "form") renderForm();
  status(`saved · ${n} favicon${n === 1 ? "" : "s"} found`);
}

for (const b of document.querySelectorAll(".tabs button")) b.addEventListener("click", () => switchView(b.dataset.view));
yamlText.addEventListener("input", touch);
$("save").addEventListener("click", async () => {
  if (await save()) backgroundFavicons();
});
$("favicons").addEventListener("click", () => fetchFavicons(false));
$("refetch").addEventListener("click", () => fetchFavicons(true));
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async (e) => {
  const files = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name));
  e.target.value = "";
  try {
    const next = parseFiles(await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))));
    if (!next.workspaces.length) throw new ConfigError("no workspaces found in the selected file(s)");
    cfg = next;
  } catch (err) {
    return fail(err);
  }
  if (view === "yaml") yamlText.value = toYaml(cfg);
  else renderForm();
  touch();
  status(`imported ${cfg.workspaces.length} workspace(s) — review, then save`);
});
$("export").addEventListener("click", () => {
  let text;
  try {
    text = toYaml(current());
  } catch (err) {
    return fail(err);
  }
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "text/yaml" })), download: "startpage.yaml" });
  a.click();
  URL.revokeObjectURL(a.href);
});
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "s") {
    e.preventDefault();
    $("save").click();
  }
});
window.addEventListener("beforeunload", (e) => {
  if (dirty) e.preventDefault();
});

// After a save, quietly fetch icons for newly added sites if already permitted.
async function backgroundFavicons() {
  const n = await updateFavicons(cfg);
  if (!n) return;
  favicons = await loadFavicons();
  if (view === "form" && !dirty) renderForm();
}
