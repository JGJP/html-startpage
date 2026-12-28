# fast startpage

A Firefox extension that replaces the **new tab** and **home page** with a minimal,
scrollable **black column of links** over a photo background (Bonjourr-style). Links
are grouped into **workspaces** — the **left/right arrow keys** switch between them —
each link shows its site's favicon (preferring the dark-mode variant), and an
optional **world clock** strip sits at the foot of the page.

Rendered in [Berkeley Mono](https://berkeleygraphics.com/typefaces/berkeley-mono/)
when installed (falling back to the system monospace stack).

```
        ░░ photo background ░░
        ┌───────────────────┐
        │ home              │
        │ ● ○               │   ← workspaces (← →)
        │ REPOS             │
        │  github           │   ← favicons cached inline
        │  gitlab           │
        │                   │
        │ MEDIA             │
        │  youtube          │
        └───────────────────┘
```

## Speed

The page is rendered once, when you save in the editor, and the resulting markup
is cached in the extension's `localStorage`. The new tab reads it synchronously
from a script at the top of `<body>` and injects it before first paint, so it
shows as fast as a static HTML file (a few ms of work, no async storage reads).
The cache is rebuilt automatically after an extension update or if browser data
is cleared.

## Editing

Open the editor from **about:addons → startpage → Preferences**, or the faint
`edit` link in the top-left corner of the new tab. It has two views of the same
config:

- **form** — settings, world clocks (time-zone picker, label, working hours) and
  workspaces → groups → links, with add / remove / reorder.
- **yaml** — the whole config as one YAML document.

**import…** loads YAML files: a combined file like the one **export** produces,
or several per-workspace files (each file becomes a workspace, in file-name
order). Imported config replaces the current one in the editor; nothing is
stored until you **save** (⌘/Ctrl+S).

## Config format

```yaml
lang: en
background: true          # photo background, loaded from Unsplash

clocks:
  - tz: America/Chicago   # IANA zone (`timezone` also accepted)
    label: Austin         # defaults to the zone name
    work: 9-17            # inclusive working hours, default 9-17
  - tz: Asia/Tokyo
    label: Tokyo
    work: 10-19

workspaces:
  - title: work
    groups:
      - title: dev
        links:
          - name: github
            url: https://github.com
          - name: youtube
            uri: https://youtube.com           # `uri` works too
          - name: custom
            url: https://example.com
            icon: https://example.com/icon.svg # image used as-is
          - name: notes
            url: https://notes.example
            icon: "✎"                          # or a glyph
```

A per-workspace file has `title` and `groups` at the top level (plus optional
`lang`/`clocks`); its title defaults to the file name minus any `NN-` ordering
prefix. Settings are taken from the first imported file that sets them.
[`src/default.yaml`](src/default.yaml) is the config used on first install.

## Using the page

- **← / →** switch workspace.
- Start typing to compose a query: **Enter** searches Google, **Tab** turns it
  into a link filter (falling through to other workspaces if nothing matches
  here), where **↑ / ↓** move, **Enter** opens, **Esc** clears.
- In the world clock, rows are ordered by UTC offset and columns line up to the
  same instant; hours outside a city's working hours are dimmed and its row turns
  red when it's currently off the clock. Click or drag across hours to mark them
  (marks recur daily and persist).

Firefox focuses the address bar on a new tab, so click the page (or press
**F6**) before typing; the home page doesn't have this issue.

## Favicons

**fetch favicons** in the editor asks for permission to contact the sites you
link to (optional, requested on first use), then resolves one icon per origin:

1. the best `<link rel="icon">` on the homepage (SVG / `media="(prefers-color-scheme: dark)"` first),
2. that icon's `-dark` sibling (e.g. `favicon-dark.svg`, how GitHub serves its white logo),
3. `/favicon.ico`.

Icons are stored inline as `data:` URIs, so the new tab never fetches them. Once
permission is granted, icons for newly added sites are fetched after each save;
**refetch all** refreshes every one. No third-party favicon services are used,
and a link with an explicit `icon` is never fetched.

## Development

```sh
ni           # install web-ext + js-yaml
nr start     # run Firefox with the extension loaded (web-ext run)
nr lint      # web-ext lint
nr build     # package to dist/ for AMO
nr sign      # sign an unlisted .xpi (needs WEB_EXT_API_KEY / WEB_EXT_API_SECRET)
nr publish   # submit a listed version to AMO with amo-metadata.json
nr vendor    # refresh src/vendor/js-yaml.mjs from node_modules
nr default-favicons  # re-bake icons for src/default.yaml links
```

```
src/
  manifest.json   MV3 manifest (new tab + home page overrides)
  newtab.html     the page shell
  boot.js         synchronous cache injection
  fallback.js     renders from storage on a cache miss
  page.js         keyboard navigation, background, world clock
  page.css        page styles
  editor.*        form / YAML editor (options page)
  config.js       YAML parsing, validation, serialization
  render.js       config → page markup
  favicon.js      favicon resolution
  store.js        storage.local + localStorage cache
  vendor/         js-yaml (unmodified, MIT)
```

## License

MITNC-1.0 — see [`LICENSE`](LICENSE). Vendored js-yaml is MIT
([`src/vendor/js-yaml.LICENSE`](src/vendor/js-yaml.LICENSE)).
