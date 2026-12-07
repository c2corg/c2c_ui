import { describe, expect, it } from 'vitest';

import { cookForumHtml } from './forum-cooked';

const forumUrl = 'https://forum.camptocamp.org';

const cook = (html: string, options: { locale?: string; timeZone?: string } = {}) => {
  const container = document.createElement('div');
  container.innerHTML = cookForumHtml(html, { forumUrl, ...options });
  return container;
};

// HTML from posts of the forum, shortened
const LIGHTBOX =
  '<div class="lightbox-wrapper"><a class="lightbox" href="https://forum.camptocamp.org/uploads/default/original/3X/d/2/d2.jpeg" ' +
  'data-download-href="https://forum.camptocamp.org/uploads/default/d2" title="IMG_2131">' +
  '<img src="https://forum.camptocamp.org/uploads/default/optimized/3X/d/2/d2_2_450x600.jpeg" alt="IMG_2131" width="450" ' +
  'height="600" srcset="/uploads/default/optimized/3X/d/2/d2_2_450x600.jpeg, /uploads/default/optimized/3X/d/2/d2_2_675x900.jpeg 1.5x">' +
  '<div class="meta"><svg class="fa d-icon d-icon-far-image svg-icon" aria-hidden="true"><use href="#far-image"></use></svg>' +
  '<span class="filename">IMG_2131</span><span class="informations">960×1280 260 KB</span></div></a></div>';

describe('cookForumHtml', () => {
  it('sanitizes the HTML', () => {
    const container = cook('<p onclick="alert(1)">a<script>alert(2)</script><a href="javascript:alert(3)">b</a></p>');

    expect(container.innerHTML).toBe('<p>a<a>b</a></p>');
  });

  it('makes the relative URLs absolute on the forum', () => {
    const container = cook(
      '<p><a class="mention" href="/u/arthurpdf">@ArthurPDF</a> <a class="mention-group notify" href="/groups/modo">@Modo</a> ' +
        '<a class="hashtag-cooked" href="/c/petites-annonces/perdu-trouve/97">#perdu</a> ' +
        '<a class="attachment" href="/uploads/short-url/abc.pdf">liste.pdf</a> ' +
        '<a href="https://www.example.com/x">x</a> <a href="//cdn.example.com/y">y</a> <a href="#footnote-1">[1]</a></p>'
    );

    expect([...container.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      forumUrl + '/u/arthurpdf',
      forumUrl + '/groups/modo',
      forumUrl + '/c/petites-annonces/perdu-trouve/97',
      forumUrl + '/uploads/short-url/abc.pdf',
      'https://www.example.com/x',
      '//cdn.example.com/y',
      '#footnote-1',
    ]);
  });

  it('makes the URLs of the responsive images absolute', () => {
    const container = cook(LIGHTBOX);

    expect(container.querySelector('img')!.getAttribute('srcset')).toBe(
      `${forumUrl}/uploads/default/optimized/3X/d/2/d2_2_450x600.jpeg, ` +
        `${forumUrl}/uploads/default/optimized/3X/d/2/d2_2_675x900.jpeg 1.5x`
    );
  });

  it('opens the links to other sites in a new tab', () => {
    const container = cook(
      `<p><a href="https://www.example.com/">other</a> <a href="${window.location.origin}/routes/1">site</a> <a href="#n">note</a></p>`
    );
    const [other, site, note] = container.querySelectorAll('a');

    expect(other.getAttribute('target')).toBe('_blank');
    expect(other.getAttribute('rel')).toBe('noopener noreferrer');
    expect(site.hasAttribute('target')).toBe(false);
    expect(note.hasAttribute('target')).toBe(false);
  });

  it('removes the overlay of the uploaded images', () => {
    const container = cook(LIGHTBOX);

    expect(container.querySelector('.meta')).toBeNull();
    expect(container.textContent).not.toContain('260 KB');
    expect(container.querySelector('a.lightbox img')).not.toBeNull();
  });

  it('removes the empty anchors of the headings', () => {
    const container = cook(
      '<h3><a name="p-1-clean" class="anchor" href="#p-1-clean" aria-label="Lien d\'en-tête"></a>Clean recent change</h3>'
    );

    expect(container.innerHTML).toBe('<h3 id="p-1-clean">Clean recent change</h3>');
  });

  it('keeps the headings the target of the links of the post', () => {
    const container = cook(
      '<p><a href="#p-1-clean">see below</a></p>' +
        '<h3><a name="p-1-clean" class="anchor" href="#p-1-clean"></a>Clean</h3>' +
        '<h3><a name="cookie" class="anchor" href="#cookie"></a>Other</h3>'
    );
    const link = container.querySelector('a[href="#p-1-clean"]')!;

    expect(container.querySelector(link.getAttribute('href')!)!.textContent).toBe('Clean');
    // not a name of Discourse: no id
    expect(container.querySelectorAll('h3')[1].hasAttribute('id')).toBe(false);
  });

  it('shows the local dates in the time zone and language of the reader', () => {
    const container = cook(
      '<p><span data-date="2026-12-24" data-time="10:00:00" class="discourse-local-date" data-timezone="Europe/Paris">' +
        '2026-12-24T09:00:00Z</span> <span data-date="2027-01-03" class="discourse-local-date" data-timezone="Europe/Paris">' +
        '2027-01-03T00:00:00Z</span></p>',
      { locale: 'en-GB', timeZone: 'America/New_York' }
    );
    const [dateTime, day] = container.querySelectorAll('.discourse-local-date');

    expect(dateTime.textContent).toBe('24 December 2026 at 04:00');
    expect(day.textContent).toBe('3 January 2027');
  });

  it('keeps the text of the forum for a date it cannot read', () => {
    const container = cook(
      '<span data-date="2026-12-24" data-time="10:00" class="discourse-local-date" data-timezone="Nowhere/Never">2026-12-24T09:00:00Z</span>'
    );

    expect(container.textContent).toBe('2026-12-24T09:00:00Z');
  });

  it('turns the placeholders of the uploaded videos into a player', () => {
    const container = cook(
      '<div class="video-placeholder-container" data-video-src="/uploads/default/original/3X/a/b/ab.mp4" ' +
        'data-thumbnail-src="/uploads/default/original/3X/a/b/ab.png"></div>' +
        '<div class="video-placeholder-container" data-video-src="javascript:alert(1)"></div>'
    );
    const videos = container.querySelectorAll('video');

    expect(videos).toHaveLength(1);
    expect(videos[0].getAttribute('src')).toBe(forumUrl + '/uploads/default/original/3X/a/b/ab.mp4');
    expect(videos[0].getAttribute('poster')).toBe(forumUrl + '/uploads/default/original/3X/a/b/ab.png');
    expect(videos[0].hasAttribute('controls')).toBe(true);
    expect(container.querySelector('.video-placeholder-container')).toBeNull();
  });

  it('makes the spoilers focusable', () => {
    const container = cook('<div class="spoiler"><p>secret</p></div>');

    expect(container.querySelector('.spoiler')!.getAttribute('tabindex')).toBe('0');
  });
});
