import config from '@/js/config';

// the image documents of the API, with what the URLs need
export type Image = {
  document_id: number;
  filename?: string;
  // just uploaded: c2c_images builds the AVIF thumbnails after the upload, and publishes them up to 20 s later
  // (THUMBNAILS_PUBLISH_DELAY), so they may not exist yet. Only the JPG ones are offered.
  modernThumbnailsPending?: boolean;
  // the size of the original (image documents), for the size of the thumbnails
  width?: number | null;
  height?: number | null;
  // an embedded image (getEmbeddedImage): its filename comes from the URL of a thumbnail, whose extension may not be the
  // original's
  filenameFromThumbnail?: boolean;
};

// the pause before each check of the AVIF thumbnails of a just uploaded image, in ms: they are published up to 20 s after
// the upload (THUMBNAILS_PUBLISH_DELAY), or later when they take longer to build
export const MODERN_THUMBNAILS_CHECK_DELAYS = [10_000, 20_000, 40_000, 80_000];

export type ImageSize = 'SI' | 'MI' | 'BI';

// the box each thumbnail fits in, without enlarging the original (v6_images: convert -resize 1500x1500>, 400x400>)
const THUMBNAIL_BOXES: Partial<Record<ImageSize, number>> = { BI: 1500, MI: 400 };

/** The size of a BI or MI thumbnail, from the size of the original image (image documents), if known */
export const getThumbnailSize = function (
  image: { width?: number | null; height?: number | null },
  size: ImageSize
): { width: number; height: number } | undefined {
  const box = THUMBNAIL_BOXES[size];
  if (!box || !image.width || !image.height) {
    return undefined;
  }
  const scale = Math.min(1, box / Math.max(image.width, image.height));
  return { width: Math.round(image.width * scale), height: Math.round(image.height * scale) };
};

/**
 * A srcset offering the thumbnail and the bigger BI one, with their widths: the browser loads BI only where the
 * thumbnail is shown wider than it is. Without the original's size, the box width stands for it.
 */
export const getResponsiveSrcset = function (image: Image, size: ImageSize, format?: ImageFormat): string | undefined {
  const widths = new Set<number>();
  const candidates: string[] = [];
  for (const candidate of [size, 'BI' as const]) {
    const url = getImageUrl(image, candidate, format);
    const width = getThumbnailSize(image, candidate)?.width ?? THUMBNAIL_BOXES[candidate];
    if (!url || !width) {
      return;
    }
    // a small original: its BI thumbnail is no bigger, and two candidates may not share a width
    if (!widths.has(width)) {
      widths.add(width);
      candidates.push(`${url} ${width}w`);
    }
  }
  return candidates.join(', ');
};

// AVIF only: the thumbnails have no WebP version (c2corg/c2c_images#1160)
export type ImageFormat = 'avif';

/**
 * When the modern (AVIF) thumbnail of a <picture> fails, e.g. not built yet or never built, show its basic one.
 *
 * The browser does not fall back to the <img> src itself when a <source> it chose fails: it shows a broken image.
 * Returns false when there was nothing to change (no modern source, or the basic image failed too).
 */
export const fallBackToBasicImage = function (img: HTMLImageElement): boolean {
  const picture = img.parentElement;
  if (picture?.tagName !== 'PICTURE') {
    return false;
  }
  // a responsive image offers its basic thumbnails in its own srcset
  const basic = img.getAttribute('srcset') || img.src;
  let changed = false;
  for (const source of picture.querySelectorAll('source')) {
    // never set it again to the same value: the browser would load the image again, and fail again, endlessly
    if (source.srcset !== basic) {
      source.srcset = basic;
      changed = true;
    }
  }
  return changed;
};

const getImageProxyUrl = function (image: Image, size?: ImageSize, format?: ImageFormat): string | undefined {
  // Until all images are migrated only images uploaded after a given timestamp
  // or with an id greater than a given one have their AVIF versions
  if (format && (!config.urls.modernThumbnailsId || image.document_id < config.urls.modernThumbnailsId)) {
    return;
  }

  const sizeArg = size ? `?size=${size}` : '';
  const formatArg = format && size ? `&extension=${format}` : '';
  return `${config.urls.api}/images/proxy/${image.document_id}${sizeArg}${formatArg}`;
};

export const getImageUrl = function (image: Image, size?: ImageSize, format?: ImageFormat): string | undefined {
  if (format && size && image.modernThumbnailsPending) {
    return;
  }

  if (!image.filename) {
    return getImageProxyUrl(image, size, format);
  }

  let backendFilename;

  if (size) {
    if (!['SI', 'MI', 'BI'].includes(size)) {
      throw new Error('Invalid size');
    }

    backendFilename = image.filename.replace('.', `${size}.`).replace(/\.(svg|avif)$/, '.jpg');
    if (format) {
      // Until all images are migrated only images uploaded after a given timestamp
      // or with an id greater than a given one have their AVIF versions
      const timestamp = Number.parseInt(image.filename.split('_')[0], 10);
      if (
        !config.urls.modernThumbnailsTimestamp ||
        Number.isNaN(timestamp) ||
        timestamp < config.urls.modernThumbnailsTimestamp
      ) {
        return;
      }
      return `${config.urls.media}/${backendFilename.substring(0, backendFilename.length - 3) + format}`;
    }
  } else {
    backendFilename = image.filename;
  }

  return `${config.urls.media}/${backendFilename}`;
};

/**
 * URL of an image embedded in rich content ([img=ID] tag cooked by the API), optionally in a modern format.
 *
 * `url` (c2c:url) is the direct media server URL, the one the API image proxy redirects to. It is used when it points
 * to our media server, so that documents embedding hundreds of images do not send hundreds of requests to the API.
 * Otherwise (older API, or another media host), the API image proxy `urlProxy` (c2c:url-proxy) is used.
 */
export const getEmbeddedImageUrl = function (
  { url, urlProxy }: { url?: string | null; urlProxy: string },
  format?: ImageFormat
): string {
  if (url && config.urls.media && url.startsWith(`${config.urls.media}/`)) {
    if (!format) {
      return url;
    }
    // same as the proxy for ?size=...&extension=...: thumbnail filename with the format as extension
    const extension = /\.[a-z0-9]+$/i;
    if (extension.test(url)) {
      return url.replace(extension, `.${format}`);
    }
  }

  // the API gives /images/proxy/ID, with a size: written otherwise, it would point anywhere once after the API URL
  if (!PROXY_PATH.test(urlProxy)) {
    return '';
  }
  return config.urls.api + urlProxy + (format ? `&extension=${format}` : '');
};

const PROXY_PATH = /^\/images\/proxy\/\d+(\?size=(SI|MI|BI))?$/;

/**
 * The image document of an embedded image ([img=ID] tag cooked by the API), as the image viewer and the offline copy
 * take it: its file name from its direct media server URL (c2c:url, the one of the size the tag asks for), so its other
 * sizes come from the media server too, not from the API image proxy. Without it (older API, image unknown to the API,
 * or another media host), only its id: the proxy.
 */
export const getEmbeddedImage = function (img: Element): Image {
  const image: Image = { document_id: Number(img.getAttribute('c2c:document-id')) };
  const url = img.getAttribute('c2c:url');
  if (url && config.urls.media && url.startsWith(`${config.urls.media}/`)) {
    // 123_456MI.jpg: 123_456.jpg (an SVG or AVIF original has JPG thumbnails, which getImageUrl gives from either name)
    const file = url.slice(config.urls.media.length + 1);
    image.filename = file.replace(/(SI|MI|BI)(\.[a-z0-9]+)$/i, '$2');
    if (image.filename !== file) {
      image.filenameFromThumbnail = true;
    }
  }
  const width = Number(img.getAttribute('c2c:width'));
  const height = Number(img.getAttribute('c2c:height'));
  if (width && height) {
    image.width = width;
    image.height = height;
  }
  return image;
};

/**
 * Calls `ready` once the AVIF thumbnail of a just uploaded image (modernThumbnailsPending) can be loaded, so that it is
 * offered instead of the JPG one without a reload of the page. Checked by loading it, which also fills the cache of the
 * browser: a browser without AVIF never calls it. Gives up after the last delay: the JPG one stays.
 */
export const whenModernThumbnailReady = function (image: Image, ready: () => void): void {
  const url = getImageUrl({ ...image, modernThumbnailsPending: false }, 'BI', 'avif');
  if (!url) {
    return;
  }
  const check = async (attempt: number) => {
    const delay = MODERN_THUMBNAILS_CHECK_DELAYS[attempt];
    if (delay === undefined) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const probe = new Image();
      probe.src = url;
      await probe.decode();
      ready();
    } catch {
      await check(attempt + 1);
    }
  };
  void check(0);
};
