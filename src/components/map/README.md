THE map component (`C2cMap.vue`), on [MapLibre GL JS](https://maplibre.org/): the maps of the pages and the edition of the
geometries (`track-editor.ts`, from the track editor of [eslopemap](https://github.com/eslopemap/eslopemap.github.io)).
The Yeti portal is on it too (`YetiMap.vue`): OpenLayers is no longer used.

- `LazyMapView` (`lazy-map-view.ts`, an async component, `<lazy-map-view>`) where the map is one part of a page: a
  static import makes the chunk of the page wait for `C2cMap.vue` and MapLibre (about half of the startup JS, #4876)
  before the page renders or asks for its document, and fail with it; `LazyMapView` lets the page render first and loads
  the map when it is mounted (not when it is seen: being under the fold changes nothing). Its template ref is null until
  then: keep the `?.`. A static `import C2cMap` only where the page has nothing to show without the map: the map pages
  (`/map`, the statistics of an outing) and the edition forms (`MapInputRow.vue`, whose views call the map as soon as
  they load). Type a ref with `InstanceType<typeof C2cMap>`, with a type-only import where the map is lazy, which keeps
  the chunk apart.
- `C2cMap.vue` creates the map and joins its parts. **A new map feature goes in a composable, a component or an overlay
  module, not in `C2cMap.vue`.** Its parts:
  - `map-layers-state.ts` (`useMapLayers`): what one map shows and how (base layer, slopes, grey, shading, protection
    areas, overlays, without a network), kept on the device; one per map, given as one object to `MapLayerPanel.vue`,
    the layers button and its panel;
  - `map-sheet.ts` (`useMapSheet`): the sheet of the map (below), with the "Tracks here" list in `TracksHereSheet.vue`;
  - `follow-position.ts` (`useFollowPosition`, `MapPositionLine.vue`): the position of the device;
  - `protection-areas.ts`: the Biodiv'Sports areas of the view and those the document crosses;
  - `track-time-markers.ts`: the times labelled on the track of an outing; `MapPlaceSearch.vue`: "Recenter on...";
  - `map-style.ts`: the sources and layers the map has from the start; `map-extent.ts`: extents.
- Data and engines without Vue, next to the component: the layers (`map-layers.ts`, `map-slopes.ts`, `map-3d-*.ts`), the
  documents (`map-documents.ts`), the overlays (`density-overlays.ts`), the editor (`track-editor.ts`, its operations in
  `src/js/geo/track-edit/`), the times of a track (`track-times.ts`), the settings in the URL (`map-url-state.ts`).
- Loaded when used: the flyover (`MapFlyover.vue`, `map-3d-flyover.ts`), the panorama (`MapPanorama.vue`,
  `panorama*.ts`), the camera view (`CameraView.vue`, its drawing of the terrain in `panorama-shade.ts`), deck.gl for
  the paragliding flights (`map-3d-flight-layers.ts`), the avalanche bulletins and the ski routes (below) and the detail
  of a bulletin.
- The page of an outing fits its track alone when it covers the outing (`outing-track.ts`), else also the waypoints of its
  routes, which may go much further.
- The GPS files: read by `src/js/geo/gps-file-input.ts` (inputs, drops, tracker activities), `gps-file.ts` (GeoJSON,
  the tracks) and `gps-file-read.ts` with the formats of `src/js/geo/formats/` (`gpx.ts`, `kml.ts`, `tcx.ts`, `fit.ts`:
  the reader of each, and the writer of GPX and KML; loaded when such a file comes); kept on the device by
  `src/stores/gps-files.ts` for the map of /map (`MapTracksPanel.vue`).
- The overlays of points (`default-overlays.ts`; their code is in `src/components/yeti/maplibre/`): ROMMA, FlowCapt and
  FFVL beacons on every map; the airspaces of openAIP (`airspaces-overlay.ts`: vector tiles of the API, a card of those
  under a click, in the sheet of the map as that of a sensitive area) on the maps that say so (`airspacesOverlay`:
  those of the documents and the lists, /map; not Yeti, the statistics of an outing nor the editor); Data-Avalanche,
  the weather stations, the avalanche bulletins and the winter hiking routes (ski routes) on the maps of winter only,
  those with `snowOverlays`. A page says so with `hasWinterActivity` (`src/js/winter-activities.ts`), /map, Yeti and
  the partner outings always. The choice of the user is kept where a
  layer is not offered: it is neither drawn, fetched, clickable nor written in the URL. With `skiRoutesSelectable` (/map,
  Yeti) a click selects a ski route, shown in `WinterRouteSheet.vue`, whose `route-actions` slot is what the page does
  with it. A document or a track under the pointer has the click. Yeti draws the bulletins and the routes itself
  (`ownerDrawsBulletinsAndRoutes`, `yeti-overlays.ts`); its coverage is one more id of `?overlays=`, on its map only.
- The public transport lines and stops (`transport-overlay.ts`, their tiles in `transport.ts`), on the maps that say so
  (`transportOverlay`: those of the airspaces) and only where `transportTiles` is configured (`C2C_TRANSPORT_TILES_URL`:
  tiles made by `transport_tiles/` of the API). A click opens `TransportInformation.vue`, with the timetable the API
  asks Navitia for. While shown, they replace the bus stops and the stations of CampTopo.
- Yeti and the other maps do not share what they show: the switches of the overlays of points are in one store (`yetix.ts`),
  which puts those of the other maps aside when Yeti opens (`setDefault`) and gives them back when it is left (`leave`).
  Only the choices made on Yeti are stored.
- For the page that owns the map (`map-extension.ts`; nothing in `C2cMap` is named after an owner): the `loaded` event
  gives the map, the anchors of the layer stack (`overlays`, `lines`, `points`, `top`: `map.addLayer(layer,
anchors.lines)`) and the sheet of the map (`OverlaySheet`: the cards of the overlays of points and of the bulletins
  are `DocumentSheet`s). The style is made once and changed in place, so the layers added then stay. `addPointerHandler`
  adds a handler to the ordered chain of the clicks and hovers (the first that returns `true` has the event: editor 0,
  3D view 10, the icon overlays 40 to 44, ski routes 45, public transport 46, protection areas
  48, bulletins 50, documents 100, airspaces
  110; the 3D view lets its clicks go on). The `context` of the `loaded` event tells an overlay of the owner what the
  map offers, its clicks and whether a document is under the pointer. The `layer-sections` slot adds sections to the
  layer panel and `layerSections` orders them (`owner`, `basemaps`, `slopes`, `overlays`, `terrain`), `layerPanelTarget`
  shows the panel in the page, `settingsKey` keeps the settings under the owner's names. Yeti uses them (`YetiMap.vue`).
- What a map keeps on the device: only a map with `rememberSettings` reads and writes its layers (under `settingsKey`);
  /map and the lists have the URL only. The grey map is not one of them: "grey whenever slopes are shown" is a setting
  of the account (`map.force_grey_with_slopes`, `stores/synced-preferences.ts`), the same for every map. The "Grey map"
  box of the Base layer section shows whether the map is grey now. Changed while slopes are shown (the expert ones from
  zoom 11), it sets that setting; otherwise it greys the page only, until the page is left. With `rememberDisplay` (Yeti),
  the map also keeps the base layer itself (not only its category), the Outings and Routes overlays, the opacities and a
  grey map of its own, apart from the account. The "Waypoints" overlay is kept per `overlayScope`
  (`waypoints-overlay.ts`): the type of document on a document page, `map`, `list-<type>`, `waypoint-add` (the form of a
  new waypoint, on by default), and one scope for each other
  map (`yeti`, `editor`, `partner-outings`, `itinevert`, `trip-planner`, `nearby-stops`, `outing-statistics`).
- CampTopo (`map-camptopo.ts`) is the vector base layer of the map, in 2D and in 3D: the style of
  [camptopo](https://github.com/c2corg/camptopo) on the vector tiles of cartes.app, offered where `campTopoStyle` is
  configured (every build: `vite.config.ts`, replaced by `docker/runtime-config.sh`). Its layers go under the grey map,
  ids prefixed `camptopo:`, but its names, drawn over the lines and markers of the app (only the danger ratings of the
  bulletins and the points of the track editor are over them; a marker under a name keeps its clicks and hovers); one
  vector map is on the map at a time, that one or a national one of the 3D view. The relief is the app's: a hillshade
  and the slopes, moved to the `c2c-relief` anchor of the style (`arrangeRelief()`); with slopes, the grey map stops
  there too, but the published style draws the sea under that anchor, so the sea is greyed (lakes are not). The contour
  lines the style leaves out are added at its `c2c-contours` anchor (`map-contours.ts`): computed in a worker of
  `maplibre-contour` from our terrain tiles, without the Mapterhorn fallback (a zoom below where ours stop). While the
  style loads, the raster map shown before stays (OpenTopoMap at first), and OpenTopoMap is shown if it does not come.
  Its settings (Base, Ski, Hike, MTB) are part of the id in the URL (`?layer=camptopo-ski`). While slopes are shown it
  is on Ski, unless the user chooses another setting for that time; the URL and the device keep the user's own. In 3D,
  it covers the world layer and the shading is that of the 3D view. The layer panel lists it first where the app is
  tried (`isTestEnvironment`), second on camptocamp.org (`inPanelOrder()`); OpenTopoMap stays the default.
- A click on a peak, a pass, a hut, a spring, a path, a lift... of CampTopo opens its card (`map-camptopo-features.ts`,
  `CampTopoFeatureSheet.vue`): invisible `camptopo-hit:` layers with the source and filter of the symbols and lines of
  the style, whose feature states highlight the feature under the pointer and the one of the card (those the tiles give
  an id). What has a click or the pointer first, from the top (`map-extension.ts`, lower priorities first):
  - the editor (every click in the form of a document; on /map and Yeti, those while drawing or with a selection, and
    those on its positions), the icons of Yeti's overlays, the point of the forecast, the diamonds of the bulletins;
  - the points of CampTopo (51), not over a document or a track (`hasDocumentAt()`; the page's own document takes no
    click);
  - the documents (100), then the lines of CampTopo (105, not over the track of the outing of the page, a tap on which
    shows the profile), then the airspaces.

  The protection areas and their tooltip give way to the features of CampTopo (`campTopoAt()`), as large surfaces, and
  so does the list of the most recent documents of a density: it is asked beside them. A handler which takes every click
  (`takesAllClicks`, the forecast) leaves CampTopo nothing. A ski route found under the click takes the place of the
  card, unless the user closed it first.

- The card of a point asks the site, as it opens, for a waypoint of its kind there (`map-camptopo-waypoint.ts`; huts,
  gîtes, shelters and bivouacs are one kind), and shows its title only meanwhile, 3 s at most. The sheet of one with the
  same name within 300 m takes the place of the card. Else the card shows in full, with a link to the nearest one within
  100 m, if any, and offers a signed-in user to create one: the form of a new waypoint, filled from its URL
  (`prefill-from-query.ts`: type, name, elevation, `lon` and `lat`).

- The map turns in 3D, and in 2D while CampTopo is drawn (`updateRotation()`): its names are upright however it is
  turned, those of the raster maps are in their images. It never tilts in 2D (`maxPitch` 0). Another base layer in 2D
  turns it back north up. On a trackpad (`trackpad-rotation.ts`), a two-finger twist in Safari, which has gesture
  events, else a slide sideways; up, down and pinch zoom. A `fitBounds` passes the bearing, or MapLibre turns the map
  north up.
- On a tilted map, and on a turned one beside a list (`showFilterControl`), the documents are filtered with a box within
  the view (`filterExtent()`), shown by an outline. The `?bbox=` of a turned list holds that box, so its link opens a
  little closer. A turned 2D map that filters without a list (`/map`) writes its whole bounds, so that nothing on the
  screen is missing: such a link opens wider.
- The rest a turned 2D map tells of its view is that view north up (`?bbox=` with `syncView`, `move`), so that it opens
  at the same zoom. While a geometry is edited, `move` is the box within the view instead: where the page searches.
- Shift+click: MapLibre's box zoom takes Shift+press and suppresses the click after it, so the map makes the click itself
  when the pointer did not move (`onShiftClick`); a drag zooms to the box as before.
- Specs: `maplibre-mock.ts` stands for MapLibre (no WebGL in jsdom), `test-utils.ts` mounts the map.
- What a click opens is a `DocumentSheet`, one at a time. `map-sheet.ts` holds it as one value: a document (with the
  "Tracks here" list it was opened from), the card of an overlay, or that list; the ski routes selected (Yetix store)
  take its place. The tracks of a density over airspaces are listed under them, in the same sheet. What a click asks
  and is answered later is dropped after another click, or once something else is opened or closed (`signal()`, and
  `resetCount` for the ski routes). Escape closes it, or goes back one step (from a sheet to the "Tracks here" list it
  was opened from, from a summit to the panorama). On a low map, the sheet hangs below the map, where the page scrolls
  to it; on a page that fills the window (`.fills-window`), it is docked at the bottom of the window, above the tab
  bar of a phone.
- The top of a `DocumentSheet` stays in sight, and sizes it (`sheet-drag.ts`): dragged up, the sheet takes the height of
  its content; dragged down, it shrinks to its title, then closes. A finger drags the bar or the title, a mouse the bar;
  a click on the bar does it too.
