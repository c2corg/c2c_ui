# Plan: CampTopo as the default base layer in test environments

Working document of the branch `feat/camptopo-default-base-layer`, to delete before its pull request.
Based on `master` at 80d50d2 (CampTopo listed first everywhere).

## Goal

- Test environments (dev server, previews, preprod: `isTestEnvironment`): a map with no saved choice shows CampTopo.
- camptocamp.org keeps OpenTopoMap as its default. Changing that later is one condition in the code.
- A new `otm` kind lets people who prefer OpenTopoMap keep it. Whoever never picked it moves to CampTopo.

Not in scope: one choice shared by all maps, sync to the account.

## Saved kinds

| Layer | Today | After |
| --- | --- | --- |
| CampTopo | `camptopo` | `camptopo` (unchanged) |
| OpenTopoMap | `topo`, never written since it is the default | `otm` |

- The default depends on the environment:
  `DEFAULT_BASE_LAYER = isTestEnvironment && config.urls.campTopoStyle ? CampTopo : OpenTopoMap`.
- A click on a layer now always saves its kind, the default included. An explicit pick then survives a change of
  default. Changing slopes or protection areas still saves no kind.
- No data to migrate: nobody has `topo` saved, so OpenTopoMap users have nothing saved and follow the default.
- CampTopo keeps the name `camptopo` rather than taking `topo`. An older tab, or a rollback, would read a new `topo`
  as OpenTopoMap and erase the choice. The behaviour is the one asked for.

## Behaviour

| Device or link | Test environments, after | camptocamp.org, after |
| --- | --- | --- |
| Never chose | CampTopo | OpenTopoMap |
| Used OpenTopoMap before this change (nothing saved) | CampTopo | OpenTopoMap |
| Had picked CampTopo | CampTopo | CampTopo |
| Had picked IGN, aerial, transport... | unchanged | unchanged |
| IGN-type kind saved, country without a national map | CampTopo | OpenTopoMap |
| Picks OpenTopoMap from now on, document pages and Yeti | stays on it | stays on it |
| Same person on `/map`, lists, editor, trip planner, nearby stops, Itinevert | CampTopo each time | OpenTopoMap |
| Yeti, OpenTopoMap clicked before | stays on it | stays on it |
| Link with `?layer=` | shows it, and a reload keeps it | same |
| Bare `/map` or list link | CampTopo | OpenTopoMap |

## Changes

1. `map-layers.ts`: the `otm` kind; export `DEFAULT_BASE_LAYER`. `baseLayerOf` falls back to it when a country has no
   national map. `baseLayers[0]` stays OpenTopoMap: offline layer, fallback when CampTopo fails, panorama mini map.
2. `map-url-state.ts`: save the kind whenever one is given. Never write a `layer` key into the stored settings.
3. URL (`withMapUrl` and `writeSettingsToUrl`): leave `layer` out only for the default layer with the Base setting,
   and, on document pages and Yeti, only if a bare URL would show the same on this device. Today a `?layer=` link to
   the default is dropped on arrival, so a reload can show another layer.
4. `C2cMap.vue`:
   - use `DEFAULT_BASE_LAYER` wherever `baseLayers[0]` or `'topo'` means "default";
   - first load on CampTopo: background only, then OpenTopoMap if CampTopo is not drawn after about 2 s (today
     OpenTopoMap shows at once, which would flash on every map). On failure, OpenTopoMap at once, as today;
   - `open3d()` picks from `shownBase`, not `base`: after a failed style, 3D shows the aerial photo again;
   - on `/map` and lists, going back to a bare URL resets the CampTopo setting to Base;
   - show the "Edit and improve map on Openstreetmap.org" link for CampTopo too (same data).
5. `yeti-map-settings.ts`: the same default in its two places.
6. e2e: answer the CampTopo style with a stub so that tests do not load cartes.app tiles; assert it was asked. The
   "map with tiles" test of `documents.spec.ts` opens `?layer=otm`.
7. Specs: those that rely on an OpenTopoMap default run as production (mock `environment-label`); new ones for each
   row of the table, and link, rewrite, reload. Update `map-url-state.spec.ts` and the map README.
8. Before the pull request: `npm run lint:no-fix && npm test && npm run build`; screenshots, light and dark, of a
   document page, `/map`, 3D and Yeti.

On camptocamp.org, people who use CampTopo will see changes 3 and 4.

## What testers will notice

- **No contour lines on the default map.** CampTopo in `c2c_ui` has hillshade only: the camptopo demo draws contours
  in the browser (`maplibre-contour`), which `c2c_ui` does not have. #5845 lists it as "later".
- Peaks, huts, paths and lifts become clickable on default maps and open a card.
- 3D opens on CampTopo, not the aerial photo (3D shows the 2D layer when it has one there).
- With slopes shown, CampTopo switches to its Ski setting. Yeti opens on CampTopo too.
- A saved topo opened offline says "CampTopo: not available offline" and shows the downloaded OpenTopoMap.

## Later pull requests

1. **Contour lines** (`maplibre-contour`, from the elevation tiles).
2. **Tile cache** (c2corg/v6-docker-compose#329). If tiles from `serveur.cartes.app` fail, the map stays blank.
3. **Change the camptocamp.org default**, only after 1 and 2.
4. **Offline CampTopo.** Estimate for a 6 × 8 km route with its 2 km margin, from a sample of real tile sizes:

   | | tiles | size |
   | --- | --- | --- |
   | OpenTopoMap, z11 to z15 (today) | about 230 | about 9 MB |
   | CampTopo vector, z11 to z14 | about 65 | about 1.4 MB |
   | + fonts, icons, style (once for all topos) | | about 0.5 MB |
   | + elevation for hillshade, up to z12 | 9 | about 1.5 MB |

   Vector stays sharp past the saved zoom. It needs: contour lines; the tile cache; the agreement of cartes.app for
   downloading and keeping tiles; style, fonts, icons, tiles and elevation in the download list and the service worker,
   staying consistent when the published style changes. Copies already saved hold OpenTopoMap tiles only, which must
   still show.
