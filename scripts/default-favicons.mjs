// Bakes favicons for the links in src/default.yaml into src/default-favicons.json,
// so a fresh install shows icons before any host permission is granted.
import { readFile, writeFile } from "node:fs/promises";
import { DOMParser } from "linkedom";

globalThis.DOMParser = DOMParser;
const { parseYaml } = await import("../src/config.js");
const { missingOrigins, resolveFavicons } = await import("../src/favicon.js");

const cfg = parseYaml(await readFile("src/default.yaml", "utf8"));
const origins = missingOrigins(cfg, {});
const found = await resolveFavicons(origins);

// Sites whose homepage redirects to a login page with no usable icon.
const overrides = { "https://calendar.google.com": "https://calendar.google.com/googlecalendar/images/favicons_2020q4/calendar_31.ico" };
for (const [origin, url] of Object.entries(overrides)) {
  if (found[origin] || !origins.includes(origin)) continue;
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  found[origin] = `data:image/x-icon;base64,${bytes.toBase64()}`;
}
await writeFile("src/default-favicons.json", JSON.stringify(found, null, 2) + "\n");
console.log(`${Object.keys(found).length}/${origins.length} icons`, origins.filter((o) => !found[o]));
