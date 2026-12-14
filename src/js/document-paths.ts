// The path of the pages of a document type in the UI: /routes, /routes/123... The topographic maps are at /papermaps, /map
// being the map of the site. The API keeps /<type>s for all of them.
export const documentPathPrefix = (documentType: string) =>
  '/' + (documentType === 'map' ? 'papermap' : documentType) + 's';

// The last segment of the path of a document page, from its title: ascii, lower case, dashes (Élina le Koala → elina-le-koala)
export const titleSlug = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
