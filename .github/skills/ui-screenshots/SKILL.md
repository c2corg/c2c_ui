---
name: ui-screenshots
description: Take screenshots of the UI at exact window sizes before and after a layout or CSS change, compare them, and pick some for the pull request. Use when changing styles, breakpoints, container queries or the shell (navigation, side menu, fixed elements), when asked for before/after screenshots, or to check a change has no unwanted visual regression.
---

# Before/after screenshots of a layout change

Tool: `node tools/screenshots.ts` (see its header for the options and the format of a shot). Work files go in
`/tmp/c2c-shots/`, never in the repository.

The goal is a sane behaviour at every width, not identical pixels: look at each DIFF, and explain it (the change,
or noise) before going on.

## 1. Serve the UI against the local API

- The local `api` (`http://localhost:6543`) answers every page without the HTTP 429 of the production API.
  Check it: `curl -s localhost:6543/health`. Without it, `--backend prod` works for a few pages.
- `npm run serve` (port 8080). On another port (`npx vite --port 8095 --strictPort`, then `--base
http://localhost:8095`), the tool turns off web security: the local API only allows the :8080 origin.
- The VS Code browser clamps the viewport to its panel: use the tool, not it, for exact sizes.
- Headless Chromium hides the scrollbars: for a box that scrolls and whose width matters (a panel of fixed columns),
  shoot with `--scrollbars` too, to see them take their width as on a desktop with a mouse.

## 2. List the shots

A JSON array in `/tmp/c2c-shots/shots.json`. Cover, for each component touched:

- the widths around each breakpoint it depends on (375, 600, 700, 769, 900, 1024, 1100, 1216, 1300, 1700), and the
  widths where its own box is narrow (a 3/4 column, beside the side menu, beside a map);
- its states: open/closed, empty/full (`click`), and the data that changes its size (a long title, no result...).
  Documents of the local database: query the API (`curl 'localhost:6543/waypoints?wtyp=access&a=14274&limit=30'`);
- `element` for a component, the whole page for the shell (offsets of the navigation, pinned maps, sticky headers).
- a phone tap on a map: `tapDocument` (`{ "type": "w", "index": 0 }`: `r` route, `w` waypoint, `o` outing) taps the
  index-th document point of the map, as a finger does, and the document sheet opens. The tool scrolls the map into
  view and waits for its canvas first (the map is drawn lazily). Use it for the sheets of `C2cMap` and of its
  `DocumentSheet`, and set `width` to a phone width (375).

```json
[
  { "name": "outing-plain", "path": "/outings/1928411", "width": 375, "height": 812 },
  {
    "name": "outing-w-sheet",
    "path": "/outings/1928411",
    "width": 375,
    "height": 812,
    "tapDocument": { "type": "w", "index": 0 }
  }
]
```

The cookie banner, the onboarding tour and the disclaimer of Yeti (`/yeti`, which covers the whole portal) are
dismissed for every shot by the page's storage, before it loads: no `click` needed for them. A `click` is only for what
the change needs (an open menu, a tab). If a shot shows another first-visit screen, dismiss it the same way in the tool,
not shot by shot.

Look at every image before trusting a `SAME` or a `DIFF`: an overlay, or a `run` that scrolled to the wrong place,
gives two identical images of something else. A `log` of what the shot is about (the class of a form, a count of items
per row) tells at once that a shot missed it.

### Maps

A clean shot of a map, on a desktop or a phone, with no script: `map` (waits for the canvas, parks the pointer so the
side menu stays shut, shoots the map alone or one corner of it) and `phone` (touch, mobile viewport, scale factor 2).
Put the state of the map in the path: `slopes=expert` (zoom 11 or more), `layer=`, `overlays=`, `bbox=` (EPSG:3857
metres, `bbox=645000,5702000,649000,5705000` is a 4 km view near Grenoble, used below).

What a headless shot shows: the OpenTopoMap base layer stays blank (it does not load in headless Chromium, with or
without a network), the markers and tracks show, and so do the slopes. The slopes are computed in the browser from
terrain tiles (Mapterhorn), so they need the network: in a sandbox that blocks it, they are blank too.

```json
[
  {
    "name": "corner-desktop",
    "path": "/map?slopes=expert&bbox=645000,5702000,649000,5705000",
    "width": 1280,
    "height": 720,
    "map": { "corner": "bottom-right", "size": [640, 300] }
  },
  {
    "name": "corner-desktop-credits",
    "path": "/map?slopes=expert&bbox=645000,5702000,649000,5705000",
    "width": 1280,
    "height": 720,
    "map": { "corner": "bottom-right", "size": [640, 300], "click": [".ol-attribution button"] }
  },
  {
    "name": "corner-phone",
    "path": "/map?slopes=expert&bbox=645000,5702000,649000,5705000",
    "width": 390,
    "height": 780,
    "phone": true,
    "map": { "corner": "bottom-right" }
  }
]
```

A hand-written Playwright script has none of that: dismiss the cookie banner (`Tout refuser`) before shooting, and
clip below it. Park the pointer away from the left (`page.mouse.move(1000, 600)`): Playwright's mouse starts at 0,0,
which opens the side menu over the first column of cards, and a shot of a card's hover moves it onto the card. Shoot
the element or a `clip`, not the page, and look at a card lower in the list when a banner or the menu hides the top.

A `:visited` state cannot be read by `getComputedStyle` (it returns the unvisited style on purpose): shoot it. Either
force it (CDP `CSS.forcePseudoState` with `visited`), or visit for real: click the link and go back, in the same
browser context. The link must then have the URL the router ends on (`/outings/1/fr/<slug>`), not the one the
router redirects from, or the browser never sees it as visited.

Measures beat images for offsets: a `log` script printing `getBoundingClientRect()` or `getComputedStyle()` values
gives a diff of numbers. To render a hidden state without data, `run` can add the markup, with the `data-v-` attribute
of the component for its scoped styles.

### The layer panel

`click` on `.ol-control-layer-switcher-button button`. Its form follows the size of the map, not of the window
(`layerPanelForm` in `C2cMap.vue`), so `log` the class of `.ol-control-layer-switcher` to know which one a shot got:

- a drawer, on `/map` and on the lists (`/outings`): on a phone, show the map of a list first
  (`.header-right button.is-hidden-tablet`);
- the dialog or the phone panel, on a document page (`/routes/<id>`);
- embedded in the page, on `/yeti`: no button, scroll to it with `run`.

## 3. Shoot before, then after

```sh
git stash                      # or: git checkout origin/master -- <changed files>
node tools/screenshots.ts shoot /tmp/c2c-shots/shots.json /tmp/c2c-shots/before --base http://localhost:8095
git stash pop                  # or: git checkout HEAD -- <changed files>
node tools/screenshots.ts shoot /tmp/c2c-shots/shots.json /tmp/c2c-shots/after --base http://localhost:8095
node tools/screenshots.ts compare /tmp/c2c-shots/before /tmp/c2c-shots/after /tmp/c2c-shots/cmp
```

`shoot` exits with 1 when a shot fails: in one command line, chain the steps with `;`, not `&&`, or the changes stay
stashed. Until they are back, don't edit nor commit them (a shoot in the background takes minutes).

A new file is not stashed by a plain `git stash`: `git stash push -u -- src` takes it too. On a branch stacked on
another pull request, the baseline is that branch, not `origin/master`.

Keep `tools/screenshots.ts` itself out of what is reverted for the baseline (`git stash -- . ':!tools'`, or leave it
out of the `git checkout` list): an older copy silently ignores the newer options (`map`, `phone`, `tapDocument`), and
the two series would differ by more than the UI.

The dev server reloads the changed files: wait a second after `stash`/`pop`. Keep `before/`, and shoot again only
the shots of what changed (`--filter`).

Noise to ignore in a DIFF:

- a box of one icon at the top left (about 23,126 to 36,136): the animation of the side menu;
- the time fields (the current time), and the random image of the Itinévert banner;
- the tiles of a map still loading: give a longer `wait`.

To check what a browser without a feature gets (container queries on iOS 15), rename the container in the style,
shoot, and put it back.

## 4. In the pull request

Pick 2 to 4 side-by-side images of `cmp/` that show the fix (the bug before, the fix after), at a width where it
showed. GitHub has no API to attach images: push them to an orphan branch of `c2corg/dummy-gh-img`, a repository
made for this, named after the PR (as its existing `c2c_ui-5432-conditions` branch), and link the raw files:

```sh
mkdir /tmp/c2c-pr-shots && cd /tmp/c2c-pr-shots && git init -q -b c2c_ui-<number>-<topic>
cp /tmp/c2c-shots/cmp/<chosen>.png . && git add . && git commit -qm "screenshots of c2corg/c2c_ui#<number>"
git push -f https://github.com/c2corg/dummy-gh-img c2c_ui-<number>-<topic>
```

`![before | after](https://raw.githubusercontent.com/c2corg/dummy-gh-img/c2c_ui-<number>-<topic>/<chosen>.png)`, with a
line saying the width and what to look at. Delete the branch once the PR is merged.
