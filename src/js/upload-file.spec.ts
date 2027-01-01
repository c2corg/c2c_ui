import type { ExpandedTags } from 'exifreader';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import c2c from '@/js/apis/c2c';
import uploadFile, { parseMetaData, storedSize, toMetadata } from '@/js/upload-file';

const ExifReader = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('exifreader', () => ({ default: ExifReader }));

describe('upload-file parseMetaData', () => {
  it('reads the date, camera, exposure and position of the metadata', () => {
    const document: Record<string, unknown> = {};

    parseMetaData(document, {
      orientation: 6,
      make: 'Canon',
      model: 'EOS',
      date: '2026:01:10 08:30:00',
      offset: '+01:00',
      exposureTime: 0.004,
      fnumber: 8,
      iso: 200,
      focalLength: 28,
      latitude: 45.175,
      longitude: 5.72,
      altitude: 2100.5,
    });

    expect(document).toMatchObject({
      camera_name: 'Canon EOS',
      exposure_time: 0.004,
      fnumber: 8,
      iso_speed: 200,
      focal_length: 28,
      elevation: 2100.5,
    });
    const { coordinates } = JSON.parse((document.geometry as { geom: string }).geom);
    // the time of the shot, with its offset
    expect(Date.parse(document.date_time as string)).toBe(Date.parse('2026-01-10T08:30:00+01:00'));
    expect(coordinates[0]).toBeCloseTo(636_747.5, 0); // 5.72° E, in Web Mercator
    expect(coordinates[1]).toBeGreaterThan(5_600_000);
  });

  it('reads an ISO 8601 date, and ignores a position out of the world', () => {
    const document: Record<string, unknown> = {};
    parseMetaData(document, { date: '2026-01-10T14:30:00+01:00', latitude: 95, longitude: 5 });
    expect(Date.parse(document.date_time as string)).toBe(Date.parse('2026-01-10T14:30:00+01:00'));
    expect(document.geometry).toBeUndefined();
  });

  it('ignores a file without metadata, and a date that cannot be read', () => {
    const document: Record<string, unknown> = {};
    parseMetaData(document, undefined);
    parseMetaData(document, { date: 'yesterday', make: 'Canon' });
    // no date: null, as before
    expect(document).toEqual({ date_time: null });
  });
});

describe('upload-file toMetadata', () => {
  // as ExifReader gives them (expanded), from an iPhone 15 Pro HEIC
  const iphone = {
    exif: {
      DateTimeOriginal: { value: ['2023:10:31 11:44:43'], description: '2023:10:31 11:44:43' },
      OffsetTimeOriginal: { value: ['+01:00'], description: '+01:00' },
      ExposureTime: { value: [1, 60], description: '1/60' },
      ISOSpeedRatings: { value: 400, description: '400' },
      FocalLengthIn35mmFilm: { value: 14, description: '14 mm' },
      FNumber: { value: [11, 5], description: 'f/2.2' },
      Make: { value: ['Apple'], description: 'Apple' },
      Model: { value: ['iPhone 15 Pro'], description: 'iPhone 15 Pro' },
      Orientation: { value: 6, description: 'right-top' },
      PixelXDimension: { value: 4032, description: '4032' },
      PixelYDimension: { value: 3024, description: '3024' },
    },
    gps: { Latitude: -52.459605555555555, Longitude: 13.321841666666666, Altitude: 50.15 },
    file: { 'Image Width': { value: 4032, description: '4032px' } },
  } as unknown as ExpandedTags;

  it('reads the EXIF and GPS tags', () => {
    expect(toMetadata(iphone)).toEqual({
      date: '2023:10:31 11:44:43',
      offset: '+01:00',
      exposureTime: 1 / 60,
      iso: 400,
      focalLength: 14,
      fnumber: 2.2,
      make: 'Apple',
      model: 'iPhone 15 Pro',
      latitude: -52.459605555555555,
      longitude: 13.321841666666666,
      altitude: 50.15,
      width: 4032,
      height: 3024,
      orientation: 6,
    });
  });

  it('detects the gain map of an HDR photo in its XMP, and not an XMP without it', () => {
    expect(
      toMetadata({ xmp: { _raw: '<rdf xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"/>' } } as ExpandedTags).hdr
    ).toBe(true);
    expect(
      toMetadata({ xmp: { _raw: '<rdf xmlns:xmp="http://ns.adobe.com/xap/1.0/"/>' } } as ExpandedTags).hdr
    ).toBeUndefined();
    expect(toMetadata({} as ExpandedTags).hdr).toBeUndefined();
  });

  it('drops the values the form refuses: 0 for unknown, an altitude below the sea', () => {
    const unknown = {
      ...iphone,
      exif: {
        ...iphone.exif,
        ExposureTime: { value: [0, 1], description: '0' },
        ISOSpeedRatings: { value: 0, description: '0' },
        FocalLengthIn35mmFilm: { value: 0, description: 'Unknown' },
      },
      gps: { ...iphone.gps, Altitude: -6 },
    } as unknown as ExpandedTags;

    expect(toMetadata(unknown)).toMatchObject({
      exposureTime: undefined,
      iso: undefined,
      focalLength: undefined,
      altitude: undefined,
    });
  });

  it('prefers the IPTC date, with its time and offset or not', () => {
    const iptc = (time?: string) =>
      toMetadata({
        ...iphone,
        iptc: {
          'Date Created': { description: '2026-01-10' },
          ...(time ? { 'Time Created': { description: time } } : {}),
        },
      } as unknown as ExpandedTags);
    expect(iptc('14:30:00+01:00')).toMatchObject({ date: '2026-01-10T14:30:00+01:00', offset: undefined });
    expect(iptc()).toMatchObject({ date: '2026-01-10T00:00:00' });
  });

  it('reads the size of the file without EXIF, and nothing more', () => {
    const tags = { file: { 'Image Width': { value: 900 }, 'Image Height': { value: 400 } } } as unknown as ExpandedTags;
    expect(toMetadata(tags)).toMatchObject({ width: 900, height: 400, date: undefined, make: undefined });
  });
});

describe('upload-file storedSize', () => {
  // the table of c2corg/c2c_images#1264, to a pixel as in c2c_images: the sides are rounded down
  it.each([
    // [width, height, stored]
    [4080, 3072, undefined], // 12 MP phone photo: the floor of 4096 x 3072 keeps it
    [3072, 4080, undefined], // and its portrait
    [4032, 3024, undefined],
    [3024, 4032, undefined],
    [1200, 800, undefined],
    [5712, 4284, { width: 4096, height: 3072 }], // 24 MP phone photo
    [8160, 6144, { width: 4087, height: 3078 }], // 50 MP mode
    [6000, 4000, { width: 4608, height: 3072 }], // camera 3:2: a height of 3072 px
    [4000, 6000, { width: 2896, height: 4344 }], // its portrait: the floor
    [5760, 3240, { width: 5461, height: 3072 }], // 16:9
    [8000, 4000, { width: 6144, height: 3072 }], // 2:1
    [12000, 4000, { width: 7745, height: 2581 }], // panorama 3:1: the ceiling of 20 MP
    [12000, 2000, { width: 10954, height: 1825 }], // panorama 6:1
    [3000, 9000, { width: 2048, height: 6144 }], // vertical panorama: the floor
  ])('%i x %i', (width, height, stored) => {
    expect(storedSize(width, height)).toEqual(stored);
  });

  it('keeps the panoramas under 20 megapixels whatever their ratio', () => {
    const { width, height } = storedSize(36000, 3000)!;
    expect(width * height).toBeLessThanOrEqual(20_000_000);
    expect(width / height).toBeCloseTo(12, 1);
  });

  it('also keeps the images under the size of a canvas, when asked', () => {
    // the budget of a 3:1 panorama is 20 MP: over the 16.7 MP of the canvas of Safari
    const { width, height } = storedSize(12000, 4000, 4096 * 4096)!;
    expect(width * height).toBeLessThanOrEqual(4096 * 4096);
    expect(width / height).toBeCloseTo(3, 2);
    // under both: kept
    expect(storedSize(4080, 3072, 4096 * 4096)).toBeUndefined();
  });
});

describe('upload-file uploadFile', () => {
  // the images the mocked browser decodes, by object URL: their natural size
  let decodable: Map<string, { width: number; height: number }>;
  let objectUrls = 0;
  let drawn: { width: number; height: number; type?: string; quality?: number; rotation: number } | undefined;

  beforeEach(() => {
    decodable = new Map();
    drawn = undefined;
    ExifReader.load.mockResolvedValue({});
    objectUrls = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++objectUrls}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.stubGlobal(
      'Image',
      class {
        public naturalWidth = 0;
        public naturalHeight = 0;
        public onload?: () => void;
        public onerror?: () => void;
        #src = '';
        public get src() {
          return this.#src;
        }
        public set src(url: string) {
          this.#src = url;
          const size = decodable.get(url);
          setTimeout(() => {
            if (size) {
              this.naturalWidth = size.width;
              this.naturalHeight = size.height;
              this.onload?.();
            } else {
              this.onerror?.();
            }
          });
        }
      }
    );
    const context = {
      translate: vi.fn(),
      rotate: vi.fn((radians: number) => (drawn = { ...drawn!, rotation: Math.round((radians * 180) / Math.PI) })),
      drawImage: vi.fn(
        (_img: unknown, _x: number, _y: number, width: number, height: number) =>
          (drawn = { rotation: 0, ...drawn, width, height })
      ),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
      type?: string,
      quality?: number
    ) {
      drawn = { ...drawn!, type, quality };
      callback(new Blob(['rendered'], { type }));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // uploads a file, and gives what was sent and the document
  // the server answers the size it stores and, when asked, a preview
  const PREVIEW = 'data:image/jpeg;base64,/9j/';
  const upload = async (file: File, angle = 0, stored: Record<string, number> = {}) => {
    // the spy is shared by the uploads of a test: only what this upload sent
    const send = vi
      .spyOn(c2c, 'uploadImage')
      .mockClear()
      .mockImplementation((data, _progress, onSuccess, _onFailure, options) => {
        const preview = options?.preview ? { preview: PREVIEW } : {};
        onSuccess({ data: { filename: '1_2.jpg', ...stored, ...preview } } as Parameters<typeof onSuccess>[0]);
        return Promise.resolve() as ReturnType<typeof c2c.uploadImage>;
      });
    const dataUrls: (string | null)[] = [];
    const document = await new Promise<Record<string, unknown>>((resolve, reject) =>
      uploadFile(file, angle, (dataUrl) => dataUrls.push(dataUrl), vi.fn(), resolve, reject)
    );
    const [sent, , , , options] = send.mock.calls[0]!;
    return { sent, options, document, dataUrls };
  };

  const file = (name: string, type: string, size?: { width: number; height: number }) => {
    const created = new File(['content'], name, { type });
    if (size) {
      // the next object URL is the one of the file
      decodable.set(`blob:${objectUrls + 1}`, size);
    }
    return created;
  };

  it('sends a photo under the limits as it is, with its metadata', async () => {
    ExifReader.load.mockResolvedValue({
      exif: { Make: { description: 'Apple' }, Model: { description: 'iPhone 15 Pro' }, Orientation: { value: 6 } },
    });
    const photo = file('photo.jpg', 'image/jpeg', { width: 2304, height: 3072 });

    const { sent, document, dataUrls } = await upload(photo);

    expect(sent).toBe(photo);
    expect(drawn).toBeUndefined();
    expect(dataUrls).toEqual(['blob:1']);
    expect(document).toMatchObject({
      camera_name: 'Apple iPhone 15 Pro',
      width: 2304,
      height: 3072,
      filename: '1_2.jpg',
    });
  });

  it('reduces a photo over the pixel budget, as JPEG 0.9', async () => {
    const { sent, document, dataUrls } = await upload(file('photo.jpg', 'image/jpeg', { width: 6000, height: 4000 }));

    expect(sent).not.toBeInstanceOf(File);
    expect(drawn).toEqual({ width: 4608, height: 3072, rotation: 0, type: 'image/jpeg', quality: 0.9 });
    expect(document).toMatchObject({ width: 4608, height: 3072, file_size: 8 });
    expect(dataUrls).toEqual(['blob:2']);
  });

  it.each([
    { width: 4080, height: 3072 },
    { width: 3072, height: 4080 },
  ])('sends a 12 MP phone photo of $width x $height as it is', async (size) => {
    const photo = file('photo.jpg', 'image/jpeg', size);
    const { sent, document } = await upload(photo);
    expect(sent).toBe(photo);
    expect(drawn).toBeUndefined();
    expect(document).toMatchObject(size);
  });

  it('reduces a panorama at the size of a canvas, under its budget of 20 MP', async () => {
    await upload(file('panorama.jpg', 'image/jpeg', { width: 12000, height: 4000 }));
    // 16.7 MP at most: Safari cannot draw more
    expect(drawn!.width * drawn!.height).toBeLessThanOrEqual(4096 * 4096);
    expect(drawn!.width / drawn!.height).toBeCloseTo(3, 2);
  });

  it('also reduces to the size of a canvas an image to turn, under its budget', async () => {
    // 18 MP, under the 20 MP budget of a 3:1 panorama
    await upload(file('panorama.jpg', 'image/jpeg', { width: 7300, height: 2465 }), 90);
    expect(drawn!.width * drawn!.height).toBeLessThanOrEqual(4096 * 4096);
    expect(drawn!.rotation).toBe(90);
  });

  it('applies the budget to the image as the user turned it', async () => {
    // 4000 x 6000 turned to a 6000 x 4000 landscape: the budget of a landscape (4608 x 3072), drawn before the rotation
    const { document } = await upload(file('photo.jpg', 'image/jpeg', { width: 4000, height: 6000 }), 90);
    expect(drawn).toMatchObject({ width: 3072, height: 4608, rotation: 90 });
    expect(document).toMatchObject({ width: 4608, height: 3072 });
  });

  it('sends an HDR photo as it is, also over the budget: the server keeps its gain map', async () => {
    ExifReader.load.mockResolvedValue({
      xmp: { _raw: '<x:xmpmeta xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"/>' },
    });
    const photo = file('hdr.jpg', 'image/jpeg', { width: 6000, height: 4000 });
    const { sent, document } = await upload(photo);
    expect(sent).toBe(photo);
    expect(drawn).toBeUndefined();
    expect(document).toMatchObject({ width: 6000, height: 4000 });
  });

  it('draws an HDR photo the user turned, or over the size the server accepts: its gain map is lost', async () => {
    ExifReader.load.mockResolvedValue({ xmp: { _raw: 'http://ns.adobe.com/hdr-gain-map/1.0/' } });
    await upload(file('hdr.jpg', 'image/jpeg', { width: 4080, height: 3072 }), 90);
    expect(drawn).toMatchObject({ rotation: 90 });

    drawn = undefined;
    const big = file('hdr.jpg', 'image/jpeg', { width: 6000, height: 4000 });
    Object.defineProperty(big, 'size', { value: 11_000_000 });
    const { sent } = await upload(big);
    expect(sent).not.toBe(big);
    expect(drawn).toMatchObject({ width: 4608, height: 3072 });
  });

  it('draws a PNG smaller until it fits the size the server accepts', async () => {
    const MiB = 1024 * 1024;
    const sizes = [30 * MiB, 15 * MiB, 9 * MiB];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
      type?: string
    ) {
      const blob = new Blob(['rendered'], { type });
      Object.defineProperty(blob, 'size', { value: sizes.shift() });
      callback(blob);
    });
    const big = file('screenshot.png', 'image/png', { width: 4080, height: 3072 });
    Object.defineProperty(big, 'size', { value: 11 * MiB });

    const { sent, document } = await upload(big);

    expect(sent.size).toBe(9 * MiB);
    expect(sizes).toEqual([]);
    // drawn three times: at 4080 x 3072, then smaller twice (30 and 15 MiB are over the limit)
    expect(drawn!.width).toBeLessThan(3200);
    expect(document.width).toBe(drawn!.width);
  });

  it('draws a photo under the budget when it is over the size the server accepts', async () => {
    const big = file('photo.jpg', 'image/jpeg', { width: 4080, height: 3072 });
    Object.defineProperty(big, 'size', { value: 11_000_000 });
    const { sent, document } = await upload(big);
    expect(sent).not.toBe(big);
    expect(drawn).toMatchObject({ width: 4080, height: 3072, rotation: 0 });
    expect(document).toMatchObject({ width: 4080, height: 3072 });
  });

  it('keeps PNG as PNG', async () => {
    await upload(file('drawing.png', 'image/png', { width: 5000, height: 4000 }));
    expect(drawn?.type).toBe('image/png');
  });

  it('turns an image the user rotated, even a small one', async () => {
    const { document } = await upload(file('photo.jpg', 'image/jpeg', { width: 1200, height: 800 }), 90);

    expect(drawn).toMatchObject({ width: 1200, height: 800, rotation: 90 });
    expect(document).toMatchObject({ width: 800, height: 1200 });
  });

  it.each([
    ['animation.gif', 'image/gif'],
    ['topo.svg', 'image/svg+xml'],
  ])('sends %s as it is', async (name, type) => {
    const image = file(name, type, { width: 5000, height: 4000 });
    const { sent } = await upload(image, 90);
    expect(sent).toBe(image);
    expect(drawn).toBeUndefined();
  });

  it('sends a HEIC the browser cannot decode as it is, sized from its EXIF, and shows the preview of the server', async () => {
    ExifReader.load.mockResolvedValue({
      exif: {
        Make: { description: 'samsung' },
        Model: { description: 'SM-G781B' },
        DateTimeOriginal: { description: '2022:04:23 08:59:35' },
        OffsetTimeOriginal: { description: '+02:00' },
        Orientation: { value: 6 },
      },
      file: { 'Image Width': { value: 4032 }, 'Image Height': { value: 3024 } },
    });
    const heic = file('photo.heic', 'image/heic');

    const { sent, options, document, dataUrls } = await upload(heic);

    expect(sent).toBe(heic);
    expect(options).toEqual({ preview: true });
    // no preview until the server answers
    expect(dataUrls).toEqual([null, PREVIEW]);
    expect(document).toMatchObject({ camera_name: 'samsung SM-G781B', width: 3024, height: 4032 });
    expect(Date.parse(document.date_time as string)).toBe(Date.parse('2022-04-23T08:59:35+02:00'));
  });

  it.each([
    ['photo.webp', 'image/webp'],
    ['photo.avif', 'image/avif'],
    ['photo.heic', 'image/heic'], // in Safari
  ])('sends %s the browser decodes as it is, even over the limits: the server converts it', async (name, type) => {
    const image = file(name, type, { width: 6000, height: 4000 });
    const { sent, options, dataUrls } = await upload(image);
    expect(sent).toBe(image);
    expect(drawn).toBeUndefined();
    expect(options).toEqual({ preview: false });
    expect(dataUrls).toEqual(['blob:1']);
  });

  it('takes the size of the original as the server stores it', async () => {
    const heic = file('photo.heic', 'image/heic');
    const { document } = await upload(heic, 0, { width: 2304, height: 3072, size: 1_200_000 });
    expect(document).toMatchObject({ width: 2304, height: 3072, file_size: 1_200_000 });
  });

  it('fails when the rendering fails, freeing the decoded file', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback: BlobCallback) => callback(null));
    const onFailure = vi.fn();
    const onSuccess = vi.fn();
    await uploadFile(
      file('photo.jpg', 'image/jpeg', { width: 6000, height: 4000 }),
      0,
      vi.fn(),
      vi.fn(),
      onSuccess,
      onFailure
    );
    expect(onFailure).toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
  });

  it('uploads a file whose metadata cannot be read', async () => {
    ExifReader.load.mockRejectedValue(new Error('Invalid image format'));
    const { sent } = await upload(file('photo.jpg', 'image/jpeg', { width: 800, height: 600 }));
    expect(sent).toBeInstanceOf(File);
  });
});
