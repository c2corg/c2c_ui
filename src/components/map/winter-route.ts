// What a ski route of the WMS of the ENSG says of itself (GetFeatureInfo): id, start, stop, name, name_<lang>,
// deniv_plus, deniv_minus and length, any of them possibly missing
import type { WinterRoute } from '@/components/yeti/yetix-types';

// "From … to …", else its name (the Swiss routes have no start nor stop), in the language of the page when it has it
export function winterRouteTitle(
  route: WinterRoute,
  $gettext: (msgid: string, params?: Record<string, string>) => string,
  lang: string | null | undefined
): string {
  const { start, stop, name } = route.properties as { start?: string; stop?: string; name?: string };
  if (start && stop) return $gettext('From %{start} to %{end}', { start, end: stop });
  return String(route.properties[`name_${lang}`] || name || $gettext('Winter hiking routes'));
}

// tells a route from another: its id, else its line
export const winterRouteKey = (route: WinterRoute) => String(route.properties.id ?? JSON.stringify(route.geometry));
