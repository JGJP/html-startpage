// Resolves each site's favicon as an inline data: URI, preferring an icon that
// reads well on black:
//   1. the best declared <link rel=icon> on the homepage (SVG / media=dark first),
//   2. that icon's `-dark` sibling (e.g. favicon.svg -> favicon-dark.svg),
//   3. <origin>/favicon.ico.
// Only the linked sites themselves are contacted. Requires host permissions.

import { originOf } from "./render.js";

const MAX_ICON_BYTES = 256 * 1024;
const TIMEOUT_MS = 10000;
const CONCURRENCY = 6;

export const HOST_PERMISSION = { origins: ["<all_urls>"] };

// Origins of links that have no explicit icon and aren't in `cache` yet.
export function missingOrigins(cfg, cache) {
  const out = new Set();
  for (const ws of cfg.workspaces)
    for (const g of ws.groups)
      for (const l of g.links) {
        const o = !l.icon && originOf(l.url);
        if (o && !(o in cache)) out.add(o);
      }
  return [...out];
}

// Resolves `origins`, returning { origin: dataUri } for the ones that have an icon.
export async function resolveFavicons(origins, onProgress = () => {}) {
  const found = {};
  const queue = [...origins];
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      const origin = queue.shift();
      const uri = await resolveOrigin(origin).catch(() => null);
      if (uri) found[origin] = uri;
      onProgress(++done, origins.length);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return found;
}

async function resolveOrigin(origin) {
  const home = await get(origin + "/");
  if (home && /html/i.test(home.headers.get("content-type") || "")) {
    const href = pickIconHref(await home.text(), home.url);
    if (href) {
      const dark = darkVariant(href);
      return (dark && (await fetchIcon(dark))) || (await fetchIcon(href)) || fetchIcon(origin + "/favicon.ico");
    }
  }
  return fetchIcon(origin + "/favicon.ico");
}

async function get(url) {
  try {
    const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

async function fetchIcon(url) {
  if (url.startsWith("data:")) return url;
  const res = await get(url);
  if (!res) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_ICON_BYTES) return null;
  const mime = sniff(bytes);
  return mime ? `data:${mime};base64,${bytes.toBase64()}` : null;
}

function pickIconHref(html, base) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  let best = null;
  let bestScore = -1;
  for (const link of doc.querySelectorAll("link[rel][href]")) {
    const rel = link.getAttribute("rel").toLowerCase();
    if (!rel.includes("icon") || rel.includes("mask-icon")) continue;
    const href = link.getAttribute("href");
    if (!href) continue;
    let score = 0;
    if (/svg/i.test(link.getAttribute("type") || "")) score += 100;
    if (/\.svg$/i.test(href.split("?")[0])) score += 100;
    if (/dark/i.test(link.getAttribute("media") || "")) score += 60;
    if (rel.includes("apple-touch")) score += 25;
    score += Math.min(parseInt(link.getAttribute("sizes") || "0", 10) || 0, 512) >> 5;
    if (score > bestScore) {
      bestScore = score;
      best = href;
    }
  }
  if (!best) return null;
  try {
    return new URL(best, base).href;
  } catch {
    return null;
  }
}

function darkVariant(url) {
  if (url.startsWith("data:")) return null;
  const q = url.indexOf("?") === -1 ? url.length : url.indexOf("?");
  const path = url.slice(0, q);
  if (!/\.(svg|png)$/i.test(path) || /-dark/i.test(path)) return null;
  const dot = path.lastIndexOf(".");
  return path.slice(0, dot) + "-dark" + path.slice(dot) + url.slice(q);
}

// Image type from magic bytes, or null (e.g. an HTML error page).
function sniff(b) {
  const at = (i, ...xs) => xs.every((x, j) => b[i + j] === (typeof x === "string" ? x.charCodeAt(0) : x));
  if (at(0, 0, 0, 1, 0)) return "image/x-icon";
  if (at(0, 0x89, "P", "N", "G")) return "image/png";
  if (at(0, "G", "I", "F", "8")) return "image/gif";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, "R", "I", "F", "F") && at(8, "W", "E", "B", "P")) return "image/webp";
  if (at(0, "B", "M")) return "image/bmp";
  if (new TextDecoder().decode(b.subarray(0, 256)).toLowerCase().includes("<svg")) return "image/svg+xml";
  return null;
}
