// The activities of winter: their maps offer Data-Avalanche, the weather stations, the avalanche bulletins and the ski
// routes (the `snow-overlays` of C2cMap), and keep their slopes offline
export const WINTER_ACTIVITIES: readonly string[] = ['skitouring', 'snowshoeing', 'snow_ice_mixed', 'ice_climbing'];

export const hasWinterActivity = (activities: readonly string[] | null | undefined) =>
  !!activities?.some((activity) => WINTER_ACTIVITIES.includes(activity));
