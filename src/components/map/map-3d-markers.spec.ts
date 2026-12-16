import { describe, expect, it } from 'vitest';

import { markerElement, translucent } from './map-3d-markers';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';

describe('translucent', () => {
  it('reads the short and long hex colours', () => {
    expect(translucent('#F93', 0.65)).toBe('rgba(255, 153, 51, 0.65)');
    expect(translucent('#d32f2f', 0.5)).toBe('rgba(211, 47, 47, 0.5)');
  });
});

describe('markerElement', () => {
  const marker = {
    lonLat: [6.8, 45.9] as [number, number],
    title: 'Refuge',
    svgSrc: '<svg><path fill="currentColor" d=""/></svg>',
    color: '#d32f2f',
    size: 28,
    zoomScaled: true,
    key: 'waypoints:w:1:point',
    document: { document_id: 1, type: 'w' } as unknown as C2cDocument,
  };

  it('draws the disc of the 2D marker: its colour translucent, its size, a white icon', () => {
    const element = markerElement(marker);
    expect(element.classList).toContain('map-3d-marker-link');
    expect(element.classList).toContain('map-3d-marker-zoom-scaled');
    expect(element.dataset.key).toBe('waypoints:w:1:point');
    expect(element.style.getPropertyValue('--marker-size')).toBe('28px');
    const body = element.querySelector<HTMLElement>('.map-3d-marker-body')!;
    expect(body.style.backgroundColor).toBe('rgba(211, 47, 47, 0.65)');
    const icon = element.querySelector<HTMLImageElement>('.map-3d-marker-icon')!;
    expect(decodeURIComponent(icon.src)).toContain('fill="white"');
    expect(element.querySelector('.map-3d-marker-label')!.textContent).toBe('Refuge');
  });

  it('is no link for the document of the page', () => {
    const element = markerElement({ ...marker, document: null, zoomScaled: false });
    expect(element.classList).not.toContain('map-3d-marker-link');
    expect(element.classList).not.toContain('map-3d-marker-zoom-scaled');
  });
});
