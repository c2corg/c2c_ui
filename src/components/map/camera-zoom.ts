// The zooms of the camera view: those the device really has, read from the browser. Two ways, by what it tells:
// - the track of the camera has a zoom (Chrome on Android): one stream, zoomed; the phone moves to its telephoto lens
//   by itself as the zoom grows
// - a telephoto lens among the cameras, by its name (Safari on iOS: "Back Telephoto Camera", in the language of the
//   device: "Caméra téléobjectif arrière", "Teleobjektiv"…): the stream opened again on it
// Only zooms in: on a panorama the summits far away are those that need it

/** A button of the zoom: the zoom of the track of the main camera, or the telephoto lens */
export type ZoomStop = { kind: 'zoom'; zoom: number } | { kind: 'tele'; deviceId: string };

/** The zooms offered with a zoom on the track, when the track allows them */
export const ZOOMS = [1, 2, 5];

/** The zoom range of a track, if it has one (`zoom` is not in the types of the DOM yet) */
export function zoomRange(track: MediaStreamTrack | undefined): { min: number; max: number } | null {
  const capabilities = track?.getCapabilities?.() as { zoom?: { min?: number; max?: number } } | undefined;
  const zoom = capabilities?.zoom;
  if (typeof zoom?.min !== 'number' || typeof zoom?.max !== 'number' || zoom.max <= zoom.min) return null;
  return { min: zoom.min, max: zoom.max };
}

/** The telephoto lens among the cameras, by its name (the names are known once the camera is allowed) */
export function telephotoLens(devices: MediaDeviceInfo[]): MediaDeviceInfo | null {
  // (accents dropped: "télé")
  const named = (device: MediaDeviceInfo) => /tele/i.test(device.label.normalize('NFD').replace(/\p{M}/gu, ''));
  return devices.find((device) => device.kind === 'videoinput' && named(device)) ?? null;
}

/**
 * The buttons of the zoom: those of the track when it zooms, else the main camera and its telephoto lens, else none (a
 * single button would do nothing)
 */
export function zoomStops(range: { min: number; max: number } | null, tele: MediaDeviceInfo | null): ZoomStop[] {
  if (range) {
    const zooms = ZOOMS.filter((zoom) => zoom >= range.min && zoom <= range.max);
    if (zooms.length > 1) return zooms.map((zoom) => ({ kind: 'zoom', zoom }));
  }
  if (tele)
    return [
      { kind: 'zoom', zoom: 1 },
      { kind: 'tele', deviceId: tele.deviceId },
    ];
  return [];
}

/** The field of view (radians) of a picture zoomed `zoom` times from one of `field` (radians) */
export function zoomedField(field: number, zoom: number): number {
  return 2 * Math.atan(Math.tan(field / 2) / zoom);
}

/** The zoom of a lens of `field` against the main camera of `mainField` (radians), to a half: 2×, 2.5×, 3×… */
export function lensZoom(mainField: number, field: number): number {
  return Math.round((2 * Math.tan(mainField / 2)) / Math.tan(field / 2)) / 2;
}
