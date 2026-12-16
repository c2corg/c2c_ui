THE map component (`C2cMap.vue`), on [MapLibre GL JS](https://maplibre.org/): the maps of the pages and the edition of the
geometries (`track-editor.ts`, from the track editor of [eslopemap](https://github.com/eslopemap/eslopemap.github.io)).
The Yeti portal is still on OpenLayers: `map-layers-ol.ts` and `src/js/libs/ol.ts` are only for it.

- `LazyMapView` (`lazy-map-view.ts`, an async component, `<lazy-map-view>`) where the page may show no map at all (a
  toggle, a `v-if`, a geometry that may be missing): `C2cMap.vue` is loaded with the first map rendered, as the map
  library is about half of the startup JS (#4876). Its template ref is null until then: keep the `?.`. Being under the
  fold is no reason: an async component loads when it is mounted, not when it is seen. A static `import C2cMap` where
  the page always shows a map (the pages of the map, the edition forms with `MapInputRow.vue`, the transport sections
  of a route or a waypoint, whose page already shows its own map): loading it later would only delay the page. Type a
  ref with `InstanceType<typeof C2cMap>`, with a type-only import where the map is lazy, which keeps the chunk apart.
- Data and engines without Vue, next to the component: the layers (`map-layers.ts`, `map-slopes.ts`, `map-3d-*.ts`), the
  documents (`map-documents.ts`), the overlays (`density-overlays.ts`), the editor (`track-editor.ts`, its operations in
  `src/js/geo/track-edit/`), the times of a track (`track-times.ts`), the settings in the URL (`map-url-state.ts`).
- Loaded when used: the flyover (`MapFlyover.vue`, `map-3d-flyover.ts`), the panorama (`MapPanorama.vue`,
  `panorama*.ts`), the camera view (`CameraView.vue`), deck.gl for the paragliding flights (`map-3d-flight-layers.ts`).
- The GPS files: read by `src/js/geo/gps-file-input.ts` (inputs, drops, tracker activities), `gps-file.ts` (GeoJSON,
  the tracks) and `gps-file-read.ts` (GPX, KML, TCX, FIT with OpenLayers, loaded when such a file comes); kept on the
  device by `src/stores/gps-files.ts` for the map of /map (`MapTracksPanel.vue`).
- Specs: `maplibre-mock.ts` stands for MapLibre (no WebGL in jsdom), `test-utils.ts` mounts the map.
