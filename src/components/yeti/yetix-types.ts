// The shapes of the Yetix state
import type { Component } from 'vue';

// a layer of the base, slopes, overlays or yeti selectors: its button, and the layer it shows
export type SelectorLayer = {
  id?: string;
  title: string;
  checked: boolean;
  image?: string;
  country?: string;
  small?: boolean;
  opacity?: number;
  blendModes?: boolean;
  disabled?: { condition: boolean; title?: string; message?: string };
  action?: () => void;
  contentComponent?: Component;
  contentTitleComponent?: Component;
};

// the legend of the yeti risk, from the yeti API: texts by language
export type YetiLegend = {
  items: { color: string; text: Record<string, string> }[];
  attributions: string[];
  comment: Record<string, string>;
};

// a winter route selected on the map: a GeoJSON feature in degrees, what the WMS GetFeatureInfo answers. The store holds no
// map objects: each map reads it at its edge
// a line chunk of the route: its positions in degrees, [longitude, latitude, elevation (0 where unknown)]
export type RouteLine = number[][];

export type WinterRoute = GeoJSON.Feature<GeoJSON.Geometry, Record<string, unknown>>;

// an item of the legend of the winter routes
export type WinterRouteLegendItem = { image: string; title: string; text?: string };

// a tab of the side panel
export type YetiTab = {
  id?: string;
  name?: string;
  title?: string;
  icon: string | string[];
  counter?: { title: string; text: string | number };
  problemIcon?: { title: string };
};

// the bulletin of a zone of the map, opened in the Bulletin tab
export type SelectedBulletin = { regionId: string; name: string };
