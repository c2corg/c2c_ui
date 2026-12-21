import { describe, expect, it } from 'vitest';

import { toPreview } from '@/js/link-preview-fallback';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const summary = (locale: object) =>
  toPreview({ locales: [{ lang: 'fr', title: 'A', ...locale }] } as C2cDocument).locales![0].summary;

describe('toPreview', () => {
  it('takes the most recent image', () => {
    const image = (id: number, date_time: string | null) => ({ document_id: id, filename: `${id}.jpg`, date_time });
    const preview = (images: object[]) => toPreview({ associations: { images } } as C2cDocument).image;
    expect(
      preview([image(1, null), image(2, '2011-07-03T09:52:40+00:00'), image(3, '2010-01-01T00:00:00+00:00')])
    ).toEqual({ document_id: 2, filename: '2.jpg', width: undefined, height: undefined });
    expect(preview([])).toBeNull();
    expect(toPreview({} as C2cDocument).image).toBeNull();
  });

  it('shortens the summary, or the description without one', () => {
    expect(summary({ summary: '!!! See [[routes/12/fr/a|the route]] and [a site](https://a.org)' })).toBe(
      'See the route and a site'
    );
    expect(summary({ summary: '[img=1/]', description: '## Title\nL# | 5c\n| a |\nA text' })).toBe('A text');
    expect(summary({ summary: null, description: 'x'.repeat(400) })).toBe('x'.repeat(300) + '…');
    expect(summary({ summary: null, description: null })).toBeNull();
  });

  it('gives what a hut offers', () => {
    expect(toPreview({ waypoint_type: 'hut', custodianship: 'no_warden' } as C2cDocument).hut_category).toBe(
      'no_warden'
    );
  });
});
