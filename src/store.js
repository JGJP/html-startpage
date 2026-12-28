// Persistence. The config and favicon cache live in storage.local (durable);
// the rendered page is mirrored into localStorage because it's the only
// storage newtab.html can read synchronously, before first paint.

import { parseYaml } from "./config.js";
import { renderPage } from "./render.js";
import { HOST_PERMISSION, missingOrigins, resolveFavicons } from "./favicon.js";

export const PAGE_KEY = "startpage.page";

export async function loadConfig() {
  const { config } = await browser.storage.local.get("config");
  return config ?? defaultConfig();
}

export async function defaultConfig() {
  const res = await fetch(browser.runtime.getURL("default.yaml"));
  return parseYaml(await res.text(), "default.yaml");
}

export async function loadFavicons() {
  const { favicons } = await browser.storage.local.get("favicons");
  return favicons ?? defaultFavicons();
}

// Icons for the links in default.yaml, baked by scripts/default-favicons.mjs.
async function defaultFavicons() {
  const res = await fetch(browser.runtime.getURL("default-favicons.json"));
  return res.json();
}

export async function saveConfig(cfg) {
  await browser.storage.local.set({ config: cfg });
  return rebuild(cfg);
}

// Renders `cfg` (or the stored config) and refreshes the localStorage cache.
export async function rebuild(cfg) {
  cfg ??= await loadConfig();
  const page = renderPage(cfg, await loadFavicons());
  localStorage.setItem(PAGE_KEY, JSON.stringify({ v: browser.runtime.getManifest().version, ...page }));
  return page;
}

export function hasHostPermission() {
  return browser.permissions.contains(HOST_PERMISSION);
}

// Fetches favicons for links not yet cached (all of them when `refetch`),
// stores them, and re-renders. Returns the number of icons found.
export async function updateFavicons(cfg, { refetch = false, onProgress } = {}) {
  if (!(await hasHostPermission())) return 0;
  const cache = refetch ? {} : await loadFavicons();
  const origins = missingOrigins(cfg, cache);
  if (!origins.length) return 0;
  const found = await resolveFavicons(origins, onProgress);
  await browser.storage.local.set({ favicons: { ...(refetch ? {} : await loadFavicons()), ...found } });
  await rebuild(cfg);
  return Object.keys(found).length;
}
