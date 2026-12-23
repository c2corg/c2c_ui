// The sources of the partner outings (GET /partner-outings) as the site shows them: the colour of each, and which
// locations are rough. Read by the list of /metaskirando and by the maps of the site (components/map/map-documents.ts).
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the colour of the markers of a source: the text colour of its badge (SourceBadge.vue); c2c outings have the colour of
// the outings on the maps of the site
export const SOURCE_COLORS: Record<string, string> = {
  c2c: '#f93',
  skitour: '#1c5a8c',
  gulliver: '#1f6a35',
  gipfelbuch: '#54308a',
  bivouak: '#8a4100',
  skitourenportal: '#8f1c48',
  onice: '#0b5f6b',
};
export const OTHER_SOURCE_COLOR = '#444';

export const sourceColor = (source: string) => SOURCE_COLORS[source] ?? OTHER_SOURCE_COLOR;

// the qualities of `geometry.quality` that tell the place of the outing only roughly: the centre of its area, its
// summit as the partner gives it, or the c2c summit the API resolved its name to (the start of the outing is somewhere
// around)
export const APPROXIMATE_QUALITIES = ['area_centroid', 'summit', 'summit_match'];

export const isApproximateQuality = (quality: string | null | undefined) =>
  !!quality && APPROXIMATE_QUALITIES.includes(quality);

/** Whether a document of the site comes from another site (a partner outing), and not from camptocamp.org */
export const isOtherSite = (document: C2cDocument) => !!document.source && document.source !== 'c2c';

/** The url if it is an http(s) one, else undefined: a link to a partner site is never a `javascript:` or `data:` one */
export const httpUrl = (url: string | null | undefined): string | undefined => {
  try {
    const { protocol } = new URL(url ?? '');
    return protocol === 'https:' || protocol === 'http:' ? (url as string) : undefined;
  } catch {
    return undefined;
  }
};
