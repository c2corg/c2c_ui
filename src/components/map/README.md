THE map component (`C2cMap.vue`), on [MapLibre GL JS](https://maplibre.org/): the maps of the pages and the edition of the
geometries (`track-editor.ts`, from the track editor of [eslopemap](https://github.com/eslopemap/eslopemap.github.io)).
The Yeti portal is still on OpenLayers: `map-layers-ol.ts` and `src/js/libs/ol.ts` are only for it.

- The pages use `<map-view>` (`C2cMap.vue`, loaded on first use), the edition forms `MapInputRow.vue`.
- Data and engines without Vue, next to the component: the layers (`map-layers.ts`, `map-slopes.ts`, `map-3d-*.ts`), the
  documents (`map-documents.ts`), the overlays (`density-overlays.ts`), the editor (`track-editor.ts`, its operations in
  `src/js/geo/track-edit/`), the times of a track (`track-times.ts`), the settings in the URL (`map-url-state.ts`).
- Loaded when used: the editor (`track-editor.ts`, `MapEditToolbar.vue`), the flyover (`MapFlyover.vue`,
  `map-3d-flyover.ts`), the panorama (`MapPanorama.vue`, `panorama*.ts`), the camera view (`CameraView.vue`), deck.gl
  for the paragliding flights (`map-3d-flight-layers.ts`). A new chunk goes in the list of `src/stores/offline.ts`,
  which keeps them for the pages saved offline.
- The GPS files: read by `src/js/geo/gps-file-input.ts` (inputs, drops, tracker activities), `gps-file.ts` (GeoJSON,
  the tracks) and `gps-file-read.ts` (GPX, KML, TCX, FIT with OpenLayers, loaded when such a file comes); kept on the
  device by `src/stores/gps-files.ts` for the map of /map (`MapTracksPanel.vue`).
- Specs: `maplibre-mock.ts` stands for MapLibre (no WebGL in jsdom), `test-utils.ts` mounts the map (`mapGlobal()`:
  what the app gives a component, for the specs of the building blocks).

## The building blocks of a map (`shell/`)

What `C2cMap.vue` is made of, for the Yeti map to be made of the same. The owner of the map (`C2cMap.vue`) calls the
composables, in the order its features need, and places their components in the slots of `MapShell.vue`; nothing is
injected. The map is never reactive (`shell.map()`, not a ref), and each composable cleans up in its own
`onBeforeUnmount`: the shell removes the map once the owner is unmounted, after them.

- `useMapShell(options)` (`use-map-shell.ts`): creates the map in the canvas of `MapShell.vue` (`onMounted`, before the
  owner's), and returns its context: `map()`, `loaded()` (a promise made at setup), `is3d`, `online`, `isFullscreen`,
  `size`, `layers` (below), `attributions`, `legend`, `layerPanelOpen`, `showLayers()`, `addLayer(layer, anchor)`,
  `getExtent()`, `fit(extent)`, `enter3d()`, `leave3d()`, `toggleFullscreen()`. Its options: the `style()` (the bottom
  from `baseStyle()`, the places of the layers added later from `anchorLayer('overlays' | 'lines' | 'points' |
'top')`), and the handlers of the owner: `showLayers` (its layers, after the base ones), `onClick(event, { touch })`
  (after the delay of a double tap, never in 3D: the owner runs its handlers in order, the editor first),
  `onResize`, `onFullscreenChange(changed)`, `hideOverlays` (the flyover), `attributionLayers`.
- `useMapLayers` (`use-map-layers.ts`, called by the shell): the base layer (2D, 3D), the slopes, the grey map (kept in
  the preferences named by `settings`: `DocumentMap`, `Yeti`), the shading, what is offered offline. The owner gives the
  first `base` and `slopes`, and keeps the others where it wants (`onChooseBase`, its own watchers).
- `MapShell.vue`: the canvas, the zoom, full screen, layers and 3D (`show3d`, `@toggle-3d`) buttons, the drawer of the
  layer panel, the credits, the scale. Slots: `#overlay` (over the canvas), `#controls-top-left` (the stack of
  buttons), `#controls-right` (the toolbars), `#layer-panel`, `#legend`, and the default one (sheets, popups).
- `MapLayerPanel.vue`: the layer panel, on the `layers` of the shell; its `sections` in their order (`base`, `slopes`,
  `terrain`, and slots of the owner for the others: `protection`, `overlays`...), `mode` `bluemode` (the drawer) or
  `whitemode` (a side panel). `MapLegend.vue`: legends by entries (a ramp or a list). `MapCompass.vue`: the compass of
  the 3D view.
- `useMapEditor` (the editor and its toolbar loaded with the first geometry), `useFollowPosition`
  (`MapLocateButton.vue`, `MapPositionLine.vue`), `usePlaceSearch` (`MapPlaceSearch.vue`): each returns its state and
  the handlers the owner wires to the map.
