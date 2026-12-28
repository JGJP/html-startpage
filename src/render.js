// Renders a config into the new-tab page's body markup. The result is cached in
// localStorage so newtab.html can inject it synchronously on every open.

// Curated Unsplash photos (scenic, Bonjourr-style). One is picked per page load.
export const BACKGROUNDS = [
  "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1439853949127-fa647821eba0?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1472214103451-9374bd1c798e?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?w=2400&q=80&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1426604966848-d7adac402bff?w=2400&q=80&auto=format&fit=crop",
];

// `favicons` maps an origin ("https://host") to a data: URI.
export function renderPage(cfg, favicons = {}) {
  const classes = new Map(); // data URI -> class index (dedupes identical icons)
  const pages = cfg.workspaces.map((ws, wi) => {
    let h = `<main class="page${wi === 0 ? " active" : ""}">\n<header class="masthead"><h1>${esc(ws.title)}</h1>`;
    if (cfg.workspaces.length > 1) {
      h += `<nav class="ws" title="← → switch workspace">`;
      for (let j = 0; j < cfg.workspaces.length; j++) h += j === wi ? `<span class="dot on"></span>` : `<span class="dot"></span>`;
      h += `</nav>`;
    }
    h += `</header>\n`;
    for (const g of ws.groups) {
      if (!g.links.length) continue;
      h += `<section class="group">\n<h2>${esc(g.title)}</h2>\n<ul>\n`;
      for (const l of g.links) {
        h += `<li><a href="${esc(l.url)}">${slot(l, favicons, classes)}<span class="name">${esc(l.name)}</span></a></li>\n`;
      }
      h += `</ul>\n</section>\n`;
    }
    return h + `</main>\n`;
  });

  let css = "";
  for (const [uri, i] of classes) css += `.fav-${i}{background-image:url("${cssString(uri)}")}\n`;

  const html =
    (css ? `<style>\n${css}</style>\n` : "") +
    (cfg.background ? `<div class="bg" id="bg"></div>\n` : "") +
    pages.join("") +
    (cfg.clocks.length ? `<div class="clocks" id="clocks"></div>\n` : "") +
    `<div class="compose" id="compose"></div>\n` +
    `<a class="edit" href="editor.html" title="edit startpage">edit</a>\n`;

  return {
    html,
    title: cfg.workspaces[0]?.title ?? "startpage",
    lang: cfg.lang,
    backgrounds: cfg.background ? BACKGROUNDS : [],
    clocks: cfg.clocks,
  };
}

// An explicit `icon` wins: an image reference is used as an <img>, anything
// else is a text glyph. Otherwise the cached favicon (or an empty, aligned slot).
function slot(link, favicons, classes) {
  if (link.icon?.startsWith("data:")) return favClass(link.icon, classes);
  if (link.icon) {
    return isImageIcon(link.icon)
      ? `<span class="slot"><img class="favimg" alt="" src="${esc(link.icon)}"></span>`
      : `<span class="slot glyph">${esc(link.icon)}</span>`;
  }
  const uri = favicons[originOf(link.url)];
  return uri ? favClass(uri, classes) : `<span class="slot"></span>`;
}

// Identical data: URIs share one CSS class, so a repeated icon is stored once.
function favClass(uri, classes) {
  if (!classes.has(uri)) classes.set(uri, classes.size);
  return `<span class="slot"><span class="favicon fav-${classes.get(uri)}"></span></span>`;
}

export function isImageIcon(s) {
  return s.includes("/") || /\.(png|svg|ico|jpe?g|gif|webp|bmp)$/i.test(s);
}

export function originOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

// Escapes a value for a double-quoted CSS string inside <style> (`<` too, so it
// can never close the element).
function cssString(s) {
  return s.replace(/["\\\n\r<]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
