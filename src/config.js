// Config model, YAML parsing/serialization and validation.
//
// Model: { lang, background, clocks: [{tz, label, start, end}],
//          workspaces: [{title, groups: [{title, links: [{name, url, icon?}]}]}] }
//
// A YAML document is either the combined format (a `workspaces` list) or a
// single-workspace file (`title` + `groups`, optionally `lang`/`clocks`), so
// per-workspace files from the old CLI can be imported as-is.

import { load, dump } from "./vendor/js-yaml.mjs";

export class ConfigError extends Error {}

export function emptyConfig() {
  return { lang: "en", background: true, clocks: [], workspaces: [] };
}

// Parses one or more YAML files into a config, CLI-style: each file adds its
// workspaces in order; lang/background/clocks come from the first file that sets them.
export function parseFiles(files) {
  const cfg = emptyConfig();
  const seen = { lang: false, background: false, clocks: false };
  for (const { name, text } of files) {
    let doc;
    try {
      doc = load(text);
    } catch (e) {
      throw new ConfigError(`${name}: ${e.message}`);
    }
    if (doc == null) continue;
    if (typeof doc !== "object" || Array.isArray(doc)) throw new ConfigError(`${name}: expected a mapping at the top level`);

    if (doc.lang != null && !seen.lang) {
      cfg.lang = String(doc.lang);
      seen.lang = true;
    }
    if (doc.background != null && !seen.background) {
      cfg.background = Boolean(doc.background);
      seen.background = true;
    }
    if (doc.clocks != null && !seen.clocks) {
      cfg.clocks = list(doc.clocks, `${name}: clocks`).map((c, i) => parseClock(c, `${name}: clock ${i + 1}`));
      seen.clocks = cfg.clocks.length > 0;
    }
    if (doc.workspaces != null) {
      list(doc.workspaces, `${name}: workspaces`).forEach((w, i) =>
        cfg.workspaces.push(parseWorkspace(w, `workspace ${i + 1}`, `${name}: workspace ${i + 1}`)),
      );
    } else if (doc.groups != null) {
      cfg.workspaces.push(parseWorkspace(doc, deriveTitle(name), name));
    }
  }
  return cfg;
}

export function parseYaml(text, name = "config") {
  return parseFiles([{ name, text }]);
}

export function toYaml(cfg) {
  const doc = {
    lang: cfg.lang,
    background: cfg.background,
    clocks: cfg.clocks.map((c) => ({ tz: c.tz, label: c.label, work: `${c.start}-${c.end}` })),
    workspaces: cfg.workspaces.map((w) => ({
      title: w.title,
      groups: w.groups.map((g) => ({
        title: g.title,
        links: g.links.map((l) => (l.icon ? { name: l.name, url: l.url, icon: l.icon } : { name: l.name, url: l.url })),
      })),
    })),
  };
  if (!doc.clocks.length) delete doc.clocks;
  return dump(doc, { lineWidth: -1, noRefs: true });
}

function parseWorkspace(w, fallbackTitle, where) {
  if (!w || typeof w !== "object") throw new ConfigError(`${where}: expected a mapping`);
  const title = w.title != null ? String(w.title) : fallbackTitle;
  return {
    title,
    groups: list(w.groups ?? [], `${where}: groups`).map((g, gi) => {
      if (!g || g.title == null) throw new ConfigError(`${where}: group ${gi + 1} needs a 'title'`);
      return {
        title: String(g.title),
        links: list(g.links ?? [], `${where}: group '${g.title}' links`).map((l, li) => {
          if (!l || l.name == null) throw new ConfigError(`${where}: link ${li + 1} in group '${g.title}' needs a 'name'`);
          const url = l.url ?? l.uri;
          if (url == null) throw new ConfigError(`${where}: link '${l.name}' in group '${g.title}' has no 'url' (or 'uri')`);
          const link = { name: String(l.name), url: String(url) };
          if (l.icon != null && l.icon !== "") link.icon = String(l.icon);
          return link;
        }),
      };
    }),
  };
}

function parseClock(c, where) {
  if (!c || typeof c !== "object") throw new ConfigError(`${where}: expected a mapping`);
  const tz = c.tz ?? c.timezone;
  if (tz == null) throw new ConfigError(`${where}: needs a 'tz' (or 'timezone')`);
  if (!isValidTimeZone(String(tz))) throw new ConfigError(`${where}: unknown time zone '${tz}'`);
  const clock = { tz: String(tz), label: c.label != null ? String(c.label) : String(tz), start: 9, end: 17 };
  if (c.work != null) {
    const m = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(String(c.work));
    if (!m || +m[1] > 24 || +m[2] > 24) throw new ConfigError(`${where}: 'work' must be a 24-hour range like "9-17", got '${c.work}'`);
    clock.start = +m[1];
    clock.end = +m[2];
  }
  return clock;
}

export function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function list(v, where) {
  if (!Array.isArray(v)) throw new ConfigError(`${where}: expected a list (block style "- item")`);
  return v;
}

// File name minus extension and an optional ordering prefix like `01-`.
function deriveTitle(name) {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "").replace(/^\d+[-_](?=.)/, "");
  return base || "startpage";
}
