// The build configuration, replaced at build time by the one of vite.config.ts (define): see src/js/config.ts

interface UrlsConfiguration {
  name: string;
  api: string;
  media: string;
  imageBackend: string;
  forum: string;
  // the CampTopo base layer: its style, without which it is not offered, and the server of its tiles (that of the style
  // when not given)
  campTopoStyle?: string;
  campTopoTiles?: string;
  tracking?: string;
  miniatures?: string;
  recaptchaKey?: string;
  // images uploaded after this timestamp, or with a greater id, have AVIF thumbnails (0: none, 1: all)
  modernThumbnailsTimestamp: number;
  modernThumbnailsId: number;
  // OAuth of the activity trackers (tracking service)
  stravaConnectAuthUrl?: string;
  stravaClientId?: string;
  decathlonConnectAuthUrl?: string;
  decathlonClientId?: string;
  suuntoConnectAuthUrl?: string;
  suuntoClientId?: string;
  polarConnectAuthUrl?: string;
  polarClientId?: string;
  corosConnectAuthUrl?: string;
  corosClientId?: string;
  // the collaborative article of the Itinévert page, created in each environment (its id differs from one to another)
  itinevertArticleId?: number;
}

interface BuildConfiguration {
  routerMode?: 'history';
  ordnanceSurveyApiKey: string;
  isBackendSelectable: boolean;
  googleAnalyticsKey: string;
  /** Itinevert: the last day of a search, in days from today. Keep it aligned with ITINEVERT_MAX_DAYS_AHEAD of the API */
  itinevertMaxDaysAhead?: number;
  urlsConfigurations: Record<string, UrlsConfiguration>;
  urls: UrlsConfiguration;
  // GitHub Pages previews only
  branchName?: string;
  publicPath: string;
}

declare const CAMPTOCAMP_CONFIG: BuildConfiguration;
// a new value for each build (vite.config.ts)
declare const C2C_BUILD_ID: string;

// Backend urls given when the container starts, over the ones of the build: see src/js/runtime-config.ts
interface RuntimeConfiguration {
  // one of the urlsConfigurations of the build, as the starting point
  backend?: string;
  urls?: Partial<UrlsConfiguration>;
  // names a non-production environment (e.g. 'preprod'): a banner and a prefix in the tab title tell it
  environmentLabel?: string;
  // false: the Outings and Routes map overlays are not offered (see src/js/tracks-overlay.ts)
  tracksOverlay?: boolean;
}

interface Window {
  CAMPTOCAMP_RUNTIME_CONFIG?: RuntimeConfiguration;
}
