import { describe, expect, it } from 'vitest';

import { lensZoom, telephotoLens, zoomedField, zoomRange, zoomStops } from './camera-zoom';

const RAD = Math.PI / 180;
const camera = (label: string, deviceId = label) => ({ kind: 'videoinput', label, deviceId }) as MediaDeviceInfo;
const trackWith = (capabilities: object) => ({ getCapabilities: () => capabilities }) as unknown as MediaStreamTrack;

describe('zoomRange', () => {
  it('reads the zoom of a track, none without one or without a range', () => {
    expect(zoomRange(trackWith({ zoom: { min: 1, max: 10, step: 0.1 } }))).toEqual({ min: 1, max: 10 });
    expect(zoomRange(trackWith({ width: { min: 1, max: 1920 } }))).toBeNull();
    expect(zoomRange(trackWith({ zoom: { min: 1, max: 1 } }))).toBeNull();
    // Firefox: no getCapabilities
    expect(zoomRange({} as MediaStreamTrack)).toBeNull();
    expect(zoomRange(undefined)).toBeNull();
  });
});

describe('telephotoLens', () => {
  it('finds the telephoto lens by its name, in the language of the device', () => {
    const iphone = [camera('Back Ultra Wide Camera'), camera('Back Camera'), camera('Back Telephoto Camera', 'tele')];
    expect(telephotoLens(iphone)?.deviceId).toBe('tele');
    expect(telephotoLens([camera('Caméra arrière'), camera('Caméra téléobjectif arrière', 'fr')])?.deviceId).toBe('fr');
    // Android: no kind of lens in the names; no names before the camera is allowed
    expect(telephotoLens([camera('camera2 0, facing back'), camera('camera2 2, facing back')])).toBeNull();
    expect(telephotoLens([camera(''), camera('')])).toBeNull();
    // a microphone is no camera
    expect(telephotoLens([{ kind: 'audioinput', label: 'Telephone', deviceId: 'mic' } as MediaDeviceInfo])).toBeNull();
  });
});

describe('zoomStops', () => {
  const tele = camera('Back Telephoto Camera', 'tele');

  it('offers the zooms of the track up to its most, before a telephoto lens', () => {
    expect(zoomStops({ min: 1, max: 10 }, tele)).toEqual([
      { kind: 'zoom', zoom: 1 },
      { kind: 'zoom', zoom: 2 },
      { kind: 'zoom', zoom: 5 },
    ]);
    expect(zoomStops({ min: 1, max: 4 }, null)).toEqual([
      { kind: 'zoom', zoom: 1 },
      { kind: 'zoom', zoom: 2 },
    ]);
  });

  it('offers the telephoto lens when the track zooms too little, nothing with neither', () => {
    expect(zoomStops({ min: 1, max: 1.5 }, tele)).toEqual([
      { kind: 'zoom', zoom: 1 },
      { kind: 'tele', deviceId: 'tele' },
    ]);
    expect(zoomStops(null, tele)).toEqual([
      { kind: 'zoom', zoom: 1 },
      { kind: 'tele', deviceId: 'tele' },
    ]);
    expect(zoomStops({ min: 1, max: 1.5 }, null)).toEqual([]);
    expect(zoomStops(null, null)).toEqual([]);
  });
});

describe('the field of view', () => {
  it('narrows with the zoom', () => {
    expect(zoomedField(62 * RAD, 1) / RAD).toBeCloseTo(62);
    expect(zoomedField(62 * RAD, 2) / RAD).toBeCloseTo(33.4, 1);
    expect(zoomedField(62 * RAD, 5) / RAD).toBeCloseTo(13.7, 1);
  });

  it('gives the zoom of a lens against the main camera, to a half', () => {
    expect(lensZoom(62 * RAD, zoomedField(62 * RAD, 3))).toBe(3);
    expect(lensZoom(62 * RAD, zoomedField(62 * RAD, 2.4))).toBe(2.5);
    expect(lensZoom(62 * RAD, 26 * RAD)).toBe(2.5);
  });
});
