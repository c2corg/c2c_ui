// This file exposes a simple function that upload a file to c2c image backend
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import type { ExpandedTags } from 'exifreader';

import Worker from '@/js/Worker';
import c2c from '@/js/apis/c2c';
import { fromLonLat } from '@/js/geo/projection';

dayjs.extend(customParseFormat);

// The metadata of the file used for the image document, read by ExifReader from its EXIF, IPTC and GPS tags
export type Metadata = {
  // the time of the shot, ISO 8601 or EXIF ('YYYY:MM:DD HH:mm:ss'), with its offset ('+01:00') or not
  date?: string;
  offset?: string;
  exposureTime?: number;
  iso?: number;
  focalLength?: number;
  fnumber?: number;
  make?: string;
  model?: string;
  // signed decimal degrees, meters
  latitude?: number;
  longitude?: number;
  altitude?: number;
  // as stored, before the orientation
  width?: number;
  height?: number;
  orientation?: number;
  // a JPEG with an HDR gain map (Ultra HDR, ISO 21496-1): the canvas would drop it
  hdr?: boolean;
};

// the image document being built from the file
type ImageDocument = Record<string, unknown>;

// sometimes, geoloc in exif is outside the world
const inWorld = (lon: number, lat: number) => lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;

// this worker will handle network upload : only on upload at a time
const worker = new Worker();

// Pixel budget of the stored originals (c2corg/c2c_images#1264, the same formula as c2c_images). The site shows 1500 px
// at most (BI thumbnail): a height of 3072 px allows a 2x thumbnail. Landscapes keep that height, with at least the 12
// megapixels of the phones' main cameras (4096x3072: a photo of 4080x3072 is never reduced, nor its portrait) and at
// most 20 megapixels (panoramas). Safari limits a canvas to 16.7 megapixels: the images the browser has to draw are
// reduced to that at most.
const REFERENCE_SIDE = 3072;
const MIN_PIXELS = 4096 * 3072;
const MAX_PIXELS = 20_000_000;
const MAX_CANVAS_PIXELS = 4096 * 4096;
// Keep in sync, the upload limit is in three places:
// - here;
// - c2c_images: MAX_UPLOAD_SIZE (src/config.ts), the same value: over it, the server answers 413;
// - v6-docker-compose: std.cache_req_body (images/v7/c2corg_varnish/vcl/processing.vcl), a little more: it counts the
//   whole request, with the form around the file, and closes the connection without an answer over it.
const MAX_UPLOAD_BYTES = 10_000_000;
// a drawing over it is drawn smaller, by the ratio of the sizes (the bytes of a PNG follow the pixels) and this margin
const FIT_MARGIN = 0.95;
const MAX_FIT_ATTEMPTS = 4;
// the namespace of the gain map in the XMP of the photo (the Pixel and OPPO photos); an MPF block with two images is not
// enough, other cameras have one without HDR
const GAIN_MAP_NAMESPACE = 'http://ns.adobe.com/hdr-gain-map/1.0/';
// SSIMULACRA2 over 80 ("high") on photos, and less storage than the 0.92 of the browsers on 2048 px (#1205)
const JPEG_QUALITY = 0.9;

const parseDate = ({ date, offset }: Metadata) => {
  if (!date) {
    return null;
  }
  const parsed = date.includes('T')
    ? dayjs(date) // IPTC, with its offset or not
    : offset
      ? dayjs(`${date} ${offset}`, 'YYYY:MM:DD HH:mm:ss Z')
      : dayjs(date, 'YYYY:MM:DD HH:mm:ss');
  return parsed.isValid() ? parsed.format() : null;
};

const parseGeometry = ({ latitude: lat, longitude: lon }: Metadata) => {
  if (lat === undefined || lon === undefined || !inWorld(lon, lat)) {
    return undefined;
  }

  const location = fromLonLat([lon, lat]);
  const geom = { coordinates: location, type: 'Point' };

  return { geom: JSON.stringify(geom) };
};

const setIfDefined = (document: ImageDocument, name: string, value: unknown) => {
  if (value !== undefined) {
    document[name] = value;
  }
};

// exported for the specs
export const parseMetaData = (document: ImageDocument, metadata: Metadata | undefined) => {
  if (!metadata) {
    return;
  }

  setIfDefined(document, 'date_time', parseDate(metadata));
  setIfDefined(document, 'exposure_time', metadata.exposureTime);
  setIfDefined(document, 'iso_speed', metadata.iso);
  setIfDefined(document, 'focal_length', metadata.focalLength);
  setIfDefined(document, 'fnumber', metadata.fnumber);
  const { make, model } = metadata;
  setIfDefined(document, 'camera_name', make && model ? `${make} ${model}` : undefined);
  setIfDefined(document, 'geometry', parseGeometry(metadata));
  setIfDefined(document, 'elevation', metadata.altitude);
};

type Tag = { value?: unknown; description?: string } | undefined;

const text = (tag: Tag) => tag?.description?.trim() || undefined;
const finite = (value: number) => (Number.isFinite(value) ? value : undefined);
// a number, or a rational: [numerator, denominator]
const number = (tag: Tag) => {
  const value = Array.isArray(tag?.value) && tag.value.length === 1 ? tag.value[0] : tag?.value;
  if (typeof value === 'number') {
    return finite(value);
  }
  if (Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'number')) {
    return finite(value[0] / value[1]);
  }
  return undefined;
};
// a value the form accepts, else none: a camera writes 0 for an unknown focal length or ISO, a GPS an altitude below
// the sea or far above the summits
const within = (value: number | undefined, min: number, max = Infinity) =>
  value !== undefined && value >= min && value <= max ? value : undefined;

// The metadata of the tags of ExifReader (exported for the specs)
export const toMetadata = (tags: ExpandedTags): Metadata => {
  const { exif = {}, iptc = {}, gps, file = {}, xmp } = tags;
  const iptcDate = text(iptc['Date Created']);
  const iptcTime = text(iptc['Time Created']);
  return {
    // IPTC first, as edited by the photographers
    date: iptcDate ? `${iptcDate}T${iptcTime ?? '00:00:00'}` : (text(exif.DateTimeOriginal) ?? text(exif.DateTime)),
    offset: iptcDate ? undefined : (text(exif.OffsetTimeOriginal) ?? text(exif.OffsetTime)),
    exposureTime: within(number(exif.ExposureTime), Number.MIN_VALUE),
    iso: within(number(exif.ISOSpeedRatings), 1),
    focalLength: within(number(exif.FocalLengthIn35mmFilm), 1),
    fnumber: number(exif.FNumber),
    make: text(exif.Make),
    model: text(exif.Model),
    latitude: gps?.Latitude,
    longitude: gps?.Longitude,
    altitude: within(gps?.Altitude, 0, 9000),
    width: number(exif.PixelXDimension) ?? number(file['Image Width']),
    height: number(exif.PixelYDimension) ?? number(file['Image Height']),
    orientation: number(exif.Orientation),
    hdr: xmp?._raw?.includes(GAIN_MAP_NAMESPACE) || undefined,
  };
};

// the metadata of JPEG, HEIC, PNG, WebP...: none when the file cannot be read
const readMetadata = async (file: File): Promise<Metadata | undefined> => {
  try {
    const { default: ExifReader } = await import('exifreader');
    return toMetadata(await ExifReader.load(file, { expanded: true }));
  } catch {
    return undefined;
  }
};

// The image decoded by the browser, upright (the browsers apply the EXIF orientation since 2020), or none: HEIC in
// Chrome and Firefox, a broken file... Its src is an object URL of the file, for the preview.
const decodeImage = (file: Blob) =>
  new Promise<HTMLImageElement | undefined>((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    img.src = url;
  });

// The number of pixels to keep of an image of that shape: a height of REFERENCE_SIDE, between MIN_PIXELS and MAX_PIXELS
export const pixelBudget = (width: number, height: number) =>
  Math.min(MAX_PIXELS, Math.max(MIN_PIXELS, (REFERENCE_SIDE * REFERENCE_SIDE * width) / height));

// The size to store an image at (as displayed, which is how the browser decodes it), or undefined to keep it: over the
// budget, or over maxPixels (exported for the specs)
export const storedSize = (width: number, height: number, maxPixels = Infinity) => {
  const budget = Math.min(pixelBudget(width, height), maxPixels);
  if (width * height <= budget) {
    return undefined;
  }
  const scale = Math.sqrt(budget / (width * height));
  // rounded down, to stay under the budget (the epsilon against the errors of floating point)
  const reduce = (side: number) => Math.max(1, Math.floor(side * scale + 1e-6));
  return { width: reduce(width), height: reduce(height) };
};

// draws the image at that size, turned clockwise by angle, and encodes it
const render = (img: HTMLImageElement, width: number, height: number, angle: number, type: string) => {
  const turned = angle % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = turned ? height : width;
  canvas.height = turned ? width : height;
  const context = canvas.getContext('2d')!;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((angle * Math.PI) / 180);
  context.drawImage(img, -width / 2, -height / 2, width, height);
  return new Promise<{ blob: Blob; width: number; height: number }>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve({ blob, width: canvas.width, height: canvas.height }) : reject(new Error('toBlob'))),
      type,
      JPEG_QUALITY
    );
  });
};

// The formats the browser reduces and turns: the others are sent as they are, and the server converts them (HEIC, WebP,
// AVIF, TIFF, GIF), reduces them, and refuses the animated ones. SVG are drawings.
const RENDERED_TYPES = new Set(['image/jpeg', 'image/png']);

// whether the user can turn the image in the browser (exported for the uploader)
export const canRender = (file: File) => RENDERED_TYPES.has(file.type);

// Sends the file as it is (with its EXIF and colour profile) unless it is a JPEG or PNG over the budget, over the size
// the server accepts, or turned by the user: then reduced and re-encoded, as JPEG (PNG stays PNG). An HDR photo is sent as
// it is, also over the budget: the server reduces it and keeps its gain map (c2c_images, ORIGINAL_AVIF_HDR). A file the
// browser cannot decode (HEIC and TIFF in Chrome and Firefox) is sent as it is, and the server answers a preview of it.
const preProcess = async (
  file: File,
  document: ImageDocument,
  metadata: Metadata | undefined,
  angle: number,
  onDataUrlReady: (dataUrl: string | null) => void
): Promise<{ data: Blob; preview: boolean }> => {
  const img = await decodeImage(file);

  if (!img) {
    onDataUrlReady(null);
    // the size before the EXIF orientation: turned for orientations 5 to 8. The server gives the size it stores.
    const { width, height, orientation = 1 } = metadata ?? {};
    if (width && height) {
      document.width = orientation >= 5 ? height : width;
      document.height = orientation >= 5 ? width : height;
    }
    return { data: file, preview: true };
  }

  const { naturalWidth: width, naturalHeight: height } = img;
  // the budget is the one of the image as displayed, after the rotation of the user: a landscape and its portrait differ
  const turned = angle % 180 !== 0;
  const shown = turned ? { width: height, height: width } : { width, height };
  const renderable = canRender(file);
  const tooBig = renderable && file.size > MAX_UPLOAD_BYTES;
  const overBudget = renderable && !!storedSize(shown.width, shown.height);
  const keepHdr = !!metadata?.hdr && file.type === 'image/jpeg' && !angle && !tooBig;

  if (!renderable || keepHdr || (!overBudget && !angle && !tooBig)) {
    onDataUrlReady(img.src);
    document.width = width;
    document.height = height;
    return { data: file, preview: false };
  }

  // drawn in a canvas: at the budget, or at the size of the canvas of the browsers when the budget is over it (also to be
  // turned, or to fit the upload limit)
  const size = storedSize(shown.width, shown.height, MAX_CANVAS_PIXELS);
  // the size drawn is the one before the rotation
  let drawn = !size ? { width, height } : turned ? { width: size.height, height: size.width } : size;
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  let rendered;
  try {
    rendered = await render(img, drawn.width, drawn.height, angle, type);
    // PNG ignores the quality: reduced until it fits what the server accepts, rather than a 413 it would get again
    for (let attempt = 0; attempt < MAX_FIT_ATTEMPTS && rendered.blob.size > MAX_UPLOAD_BYTES; attempt++) {
      const scale = Math.sqrt(MAX_UPLOAD_BYTES / rendered.blob.size) * FIT_MARGIN;
      drawn = {
        width: Math.max(1, Math.floor(drawn.width * scale)),
        height: Math.max(1, Math.floor(drawn.height * scale)),
      };
      rendered = await render(img, drawn.width, drawn.height, angle, type);
    }
  } finally {
    // the decoded file is not the preview: freed, also when the rendering fails
    URL.revokeObjectURL(img.src);
  }
  onDataUrlReady(URL.createObjectURL(rendered.blob));
  document.file_size = rendered.blob.size;
  document.width = rendered.width;
  document.height = rendered.height;
  return { data: rendered.blob, preview: false };
};

// angle should be one of 0, 90, 180, 270 (in degrees, clockwise)
const uploadFile = async (
  file: File,
  angle: number,
  onDataUrlReady: (dataUrl: string | null) => void,
  onUploadProgress: (event: unknown) => void,
  onSuccess: (document: ImageDocument) => void,
  onFailure: (error?: unknown) => void
) => {
  try {
    const document: ImageDocument = {};
    const metadata = await readMetadata(file);
    parseMetaData(document, metadata);
    const { data, preview } = await preProcess(file, document, metadata, angle || 0, onDataUrlReady);
    // do the upload
    worker.push(
      c2c.uploadImage.bind(c2c),
      data,
      onUploadProgress,
      (event: { data: { filename: string; width?: number; height?: number; size?: number; preview?: string } }) => {
        const { filename, width, height, size } = event.data;
        document.filename = filename;
        // the original as stored: the server converts some formats, and reduces the images over the limits (not SVG)
        setIfDefined(document, 'width', width);
        setIfDefined(document, 'height', height);
        setIfDefined(document, 'file_size', size);
        // a data URL, from the servers that make it
        if (preview && event.data.preview?.startsWith('data:image/')) {
          onDataUrlReady(event.data.preview);
        }
        onSuccess(document);
      },
      onFailure,
      { preview }
    );
  } catch {
    onFailure();
  }
};

export default uploadFile;
