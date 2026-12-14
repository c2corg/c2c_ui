// The position of the device when the browser already lets the site know it: the outings of a day are then sorted
// from there. The site asks for a position on an action of the user only (js/geolocation.ts): no prompt here.

/** The position in longitude, latitude, when the permission is already granted; null otherwise or on any failure */
export async function grantedPosition(): Promise<[number, number] | null> {
  try {
    if (!navigator.geolocation || !navigator.permissions) {
      return null;
    }
    const status = await navigator.permissions.query({ name: 'geolocation' });
    if (status.state !== 'granted') {
      return null;
    }
    return await new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve([coords.longitude, coords.latitude]),
        () => resolve(null),
        // an approximate and recent enough position will do
        { enableHighAccuracy: false, maximumAge: 3_600_000, timeout: 10_000 }
      )
    );
  } catch {
    return null;
  }
}
