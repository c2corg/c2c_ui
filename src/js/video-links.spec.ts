import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  addPlayButtons,
  addThumbnails,
  applyCredits,
  formatDuration,
  canonicalUrl,
  linkOfEmbed,
  parseEmbedSrc,
  playerUrl,
  readVideoLink,
  type VideoCredit,
  type VideoRef,
} from './video-links';

const YT = 'dQw4w9WgXcQ';

const html = (content: string) => {
  const container = document.createElement('div');
  container.innerHTML = content;
  return container;
};

describe('readVideoLink', () => {
  it('reads a link cooked by the API', () => {
    const [link] = html(
      `<a c2c:role="video" c2c:provider="youtube" c2c:video-id="${YT}" c2c:start="90" c2c:form="link">x</a>`
    ).children;
    expect(readVideoLink(link)).toEqual({ provider: 'youtube', videoId: YT, start: 90 });
  });

  it.each([
    ['another role', `<a c2c:role="internal-link" c2c:provider="youtube" c2c:video-id="${YT}">x</a>`],
    ['an unknown site', `<a c2c:role="video" c2c:provider="evil" c2c:video-id="${YT}">x</a>`],
    ['an id that is no YouTube id', '<a c2c:role="video" c2c:provider="youtube" c2c:video-id="a/../b?c">x</a>'],
    ['a Vimeo id with a path', '<a c2c:role="video" c2c:provider="vimeo" c2c:video-id="1/../../x">x</a>'],
  ])('refuses %s', (_, content) => {
    expect(readVideoLink(html(content).children[0])).toBeNull();
  });

  it('ignores a start that is no number', () => {
    const [link] = html(
      `<a c2c:role="video" c2c:provider="vimeo" c2c:video-id="1/abcdef" c2c:start="x">x</a>`
    ).children;
    expect(readVideoLink(link)).toEqual({ provider: 'vimeo', videoId: '1/abcdef', start: undefined });
  });
});

describe('parseEmbedSrc', () => {
  it.each<[string, VideoRef | null]>([
    [`//www.youtube.com/embed/${YT}`, { provider: 'youtube', videoId: YT, start: undefined }],
    [`https://www.youtube-nocookie.com/embed/${YT}?start=5`, { provider: 'youtube', videoId: YT, start: 5 }],
    ['//player.vimeo.com/video/8654134?title=0&byline=0', { provider: 'vimeo', videoId: '8654134' }],
    [
      '//www.dailymotion.com/embed/video/x28z33?theme=none',
      { provider: 'dailymotion', videoId: 'x28z33', start: undefined },
    ],
    ['https://www.youtube.com/embed/short', null],
    ['https://www.youtube.com.evil.example/embed/dQw4w9WgXcQ', null],
    ['https://evil.example/embed/dQw4w9WgXcQ', null],
    ['javascript://www.youtube.com/%0aalert(1)', null],
    ['', null],
  ])('reads %s', (src, ref) => {
    expect(parseEmbedSrc(src)).toEqual(ref);
  });
});

describe('addresses', () => {
  it.each<[VideoRef, string, string]>([
    [
      { provider: 'youtube', videoId: YT, start: 90 },
      `https://www.youtube.com/watch?v=${YT}&t=90`,
      `https://www.youtube-nocookie.com/embed/${YT}?autoplay=1&start=90`,
    ],
    [
      { provider: 'vimeo', videoId: '123/abcdef12', start: 30 },
      'https://vimeo.com/123/abcdef12#t=30s',
      'https://player.vimeo.com/video/123?autoplay=1&dnt=1&h=abcdef12#t=30s',
    ],
    [
      { provider: 'dailymotion', videoId: 'x28z33' },
      'https://www.dailymotion.com/video/x28z33',
      'https://www.dailymotion.com/embed/video/x28z33?autoplay=1',
    ],
  ])('of %o', (ref, canonical, player) => {
    expect(canonicalUrl(ref)).toBe(canonical);
    expect(playerUrl(ref)).toBe(player);
  });
});

describe('linkOfEmbed', () => {
  it('turns an old player into the link of its video, as the API cooks it now', () => {
    const root = html(`<p>a</p><div c2c:role="video"><iframe src="//www.youtube.com/embed/${YT}"></iframe></div>`);
    linkOfEmbed(root);
    expect(root.innerHTML).toBe(
      `<p>a</p><p><a href="https://www.youtube.com/watch?v=${YT}" c2c:role="video" c2c:provider="youtube" ` +
        `c2c:video-id="${YT}" c2c:form="embed">https://www.youtube.com/watch?v=${YT}</a></p>`
    );
  });

  it('turns another iframe of a video into a link, and removes the others', () => {
    const root = html(
      '<p>see <iframe src="https://player.vimeo.com/video/1"></iframe></p>' +
        '<iframe src="https://evil.example/"></iframe>' +
        '<div c2c:role="video"><iframe src="https://evil.example/"></iframe></div>'
    );
    linkOfEmbed(root);
    expect(root.querySelector('iframe')).toBeNull();
    expect(root.innerHTML).toBe(
      '<p>see <a href="https://vimeo.com/1" c2c:role="video" c2c:provider="vimeo" c2c:video-id="1" ' +
        'c2c:form="link">https://vimeo.com/1</a></p>'
    );
  });
});

describe('addPlayButtons', () => {
  const labels = { play: 'play', close: 'close', player: (title: string) => `player ${title}` };
  const link = `<a href="https://www.youtube.com/watch?v=${YT}" c2c:role="video" c2c:provider="youtube" c2c:video-id="${YT}">Vidéo</a>`;

  it('opens the player under the paragraph on a click only, and closes it', () => {
    const container = html(`<p>see ${link} here<br>next</p><p>after</p>`);
    addPlayButtons(container, labels);
    expect(container.querySelector('iframe')).toBeNull();

    const button = container.querySelector<HTMLButtonElement>('button.video-play')!;
    expect(button.previousSibling!.textContent).toBe(' ');
    expect(button.textContent).toBe('▶ play');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();
    const iframe = container.querySelector('iframe')!;
    expect(iframe.parentElement!.previousElementSibling).toBe(container.querySelector('p'));
    expect(iframe.src).toBe(`https://www.youtube-nocookie.com/embed/${YT}?autoplay=1`);
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-presentation');
    expect(iframe.title).toBe('player Vidéo');
    expect(iframe.referrerPolicy).toBe('strict-origin-when-cross-origin');
    expect(button.textContent).toBe('■ close');
    expect(button.getAttribute('aria-expanded')).toBe('true');

    button.click();
    expect(container.querySelector('iframe')).toBeNull();
    expect(button.textContent).toBe('▶ play');
  });

  it('leaves the links it cannot play, and adds one button only', () => {
    const container = html(`<a c2c:role="video" c2c:provider="evil" c2c:video-id="x">x</a>${link}`);
    addPlayButtons(container, labels);
    addPlayButtons(container, labels);
    expect(container.querySelectorAll('button')).toHaveLength(1);
  });
});

describe('addThumbnails', () => {
  const labels = { play: 'play', close: 'close', player: (title: string) => `player ${title}` };
  const options = {
    url: (key: string) => `https://api.test/videos/thumbnail?id=${key}`,
    label: (t: string) => `play ${t}`,
  };
  const embed = (form = 'embed') =>
    `<a href="https://www.youtube.com/watch?v=${YT}" c2c:role="video" c2c:provider="youtube" c2c:video-id="${YT}" c2c:form="${form}">https://www.youtube.com/watch?v=${YT}</a>`;
  const prepared = (content: string) => {
    const container = html(content);
    addPlayButtons(container, labels);
    addThumbnails(container, options);
    return container;
  };

  it('shows the thumbnail of a [video] alone on its line, the player in its place on a click', () => {
    const container = prepared(`<p>${embed()}</p><p>after</p>`);
    const paragraph = container.querySelector('p')!;
    const thumbnail = paragraph.querySelector<HTMLButtonElement>('button.video-thumbnail')!;
    expect(thumbnail.querySelector('img')!.src).toBe(`https://api.test/videos/thumbnail?id=youtube:${YT}`);
    expect(thumbnail.querySelector('img')!.alt).toBe('');
    expect(thumbnail.getAttribute('aria-label')).toBe(`play https://www.youtube.com/watch?v=${YT}`);
    // above the link (its caption); its play button hidden (video-embed), the thumbnail plays
    expect(paragraph.firstElementChild).toBe(thumbnail);
    expect(paragraph.classList.contains('video-embed')).toBe(true);
    expect(container.querySelector('iframe')).toBeNull();

    thumbnail.click();
    // in place of the thumbnail, the caption under it
    expect(thumbnail.nextElementSibling!.querySelector('iframe')).not.toBeNull();
    expect(paragraph.classList.contains('video-playing')).toBe(true);
    expect(container.querySelector('.video-play')!.textContent).toBe('■ close');

    container.querySelector<HTMLButtonElement>('.video-play')!.click();
    expect(container.querySelector('iframe')).toBeNull();
    expect(paragraph.classList.contains('video-playing')).toBe(false);
  });

  it('shows the thumbnail of a paragraph the text says playing', () => {
    const container = prepared(`<p class="video-playing">${embed()}</p>`);
    expect(container.querySelector('p')!.classList.contains('video-playing')).toBe(false);
    expect(container.querySelector('.video-thumbnail')).not.toBeNull();
  });

  it('shows the duration on the thumbnail', () => {
    const container = prepared(`<p>${embed()}</p>`);
    const duration = container.querySelector<HTMLElement>('.video-thumbnail-duration')!;
    expect(duration.hidden).toBe(true);
    applyCredits(container, [{ provider: 'youtube', video_id: YT, status: 'ok', title: 'Bunny', duration: 62 }], {
      gone: 'video removed',
      restricted: 'not playable',
    });
    expect(duration.hidden).toBe(false);
    expect(duration.textContent).toBe('1:02');
  });

  it('leaves a video beside an image, punctuation, or in a paragraph of a list item', () => {
    const container = prepared(
      `<p>${embed()}<img src="https://media.test/1.jpg"></p><p>${embed()} !</p><ul><li><p>${embed()}</p></li></ul>`
    );
    expect(container.querySelectorAll('.video-thumbnail')).toHaveLength(0);
    // a line break and spaces are nothing
    expect(prepared(`<p> ${embed()}<br></p>`).querySelectorAll('.video-thumbnail')).toHaveLength(1);
  });

  it('credits the author whatever the duration on the thumbnail', () => {
    const container = prepared(`<p>${embed()}</p>`);
    applyCredits(
      container,
      [{ provider: 'youtube', video_id: YT, status: 'ok', title: 'Bunny', author_name: '42', duration: 42 }],
      { gone: 'video removed', restricted: 'not playable' }
    );
    expect(container.querySelector('.video-credit')!.textContent).toContain('42');
  });

  it('credits the author when a moderation mark sits before the video', () => {
    const container = prepared(
      `<p><a href="https://x.test">x</a><a class="link-mark tag">broken</a> and ${embed('link')}</p>`
    );
    applyCredits(
      container,
      [{ provider: 'youtube', video_id: YT, status: 'ok', title: 'Blender film', author_name: 'Blender' }],
      { gone: 'video removed', restricted: 'not playable' }
    );
    expect(container.querySelector('.video-credit')!.textContent).toContain('Blender');
  });

  it('leaves a link, a video in a sentence or a list, and adds one thumbnail only', () => {
    const container = prepared(
      `<p>${embed('link')}</p><p>see ${embed()}</p><ul><li>${embed()}</li></ul><p>${embed()} <a href="https://x.test">x</a></p>`
    );
    addThumbnails(container, options);
    expect(container.querySelectorAll('.video-thumbnail')).toHaveLength(0);

    const alone = prepared(`<p>${embed()}</p>`);
    addThumbnails(alone, options);
    expect(alone.querySelectorAll('.video-thumbnail')).toHaveLength(1);
  });

  it('removes the thumbnail the API does not give, and the one of a video removed', () => {
    const missing = prepared(`<p>${embed()}</p>`);
    missing.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(missing.querySelector('.video-thumbnail')).toBeNull();
    // its play button shown again
    expect(missing.querySelector('p')!.classList.contains('video-embed')).toBe(false);

    const gone = prepared(`<p>${embed()}</p>`);
    applyCredits(gone, [{ provider: 'youtube', video_id: YT, status: 'gone' }], {
      gone: 'video removed',
      restricted: 'not playable',
    });
    expect(gone.querySelector('.video-thumbnail')).toBeNull();
    expect(gone.querySelector('p')!.classList.contains('video-embed')).toBe(false);
    expect(gone.textContent).toContain('(video removed)');
  });
});

describe('applyCredits', () => {
  const labels = { gone: 'removed', restricted: 'not playable here' };
  const play = { play: 'play', close: 'close', player: (title: string) => title };
  const youtube = (text: string, extra = '') =>
    `<a href="https://www.youtube.com/watch?v=${YT}" c2c:role="video" c2c:provider="youtube" c2c:video-id="${YT}"${extra}>${text}</a>`;
  const ok: VideoCredit = {
    provider: 'youtube',
    video_id: YT,
    status: 'ok',
    title: 'Big Buck Bunny',
    author_name: 'Blender',
    author_url: 'https://www.youtube.com/@BlenderOfficial',
    duration: null,
  };
  const shown = (content: string, credits: VideoCredit[] = [ok]) => {
    const container = html(content);
    addPlayButtons(container, play);
    applyCredits(container, credits, labels);
    return container;
  };

  it('shows the title in place of an address, the author and the site after the play button', () => {
    const container = shown(`<p>${youtube(`https://www.youtube.com/watch?v=${YT}`)}</p>`);
    expect(container.querySelector('a')!.textContent).toBe('Big Buck Bunny');
    expect(container.querySelector('p')!.textContent).toBe('Big Buck Bunny ▶ play Blender · YouTube');
  });

  it('keeps the words of the link, the title on hover', () => {
    const container = shown(`<p>see the ${youtube('Vidéo')} of the day</p>`);
    const link = container.querySelector('a')!;
    expect(link.textContent).toBe('Vidéo');
    expect(link.title).toBe('Big Buck Bunny');
    expect(container.querySelector('.video-credit')!.textContent).toBe(' Blender · YouTube');
  });

  it('keeps a title written in the link', () => {
    const container = shown(`<p>${youtube('the run', ' title="our run"')}</p>`);
    expect(container.querySelector('a')!.title).toBe('our run');
  });

  it.each([
    ['the author linked', '<a href="https://www.youtube.com/@BlenderOfficial">Blender Studio</a>', ' YouTube'],
    ['the author named', 'by blender', ' YouTube'],
    ['the site named', '(youtube)', ' Blender'],
    ['both', 'by Blender on YouTube', null],
  ])('leaves out what the text already says: %s', (_, around, credit) => {
    const container = shown(`<p>${youtube('the run')} ${around}</p>`);
    expect(container.querySelector('.video-credit')?.textContent ?? null).toBe(credit);
  });

  it('shows the duration in the play button', () => {
    const container = shown(`<p>${youtube('x')}</p>`, [{ ...ok, duration: 118 }]);
    expect(container.querySelector('button')!.textContent).toBe('▶ 1:58');
    container.querySelector('button')!.click();
    container.querySelector('button')!.click();
    expect(container.querySelector('button')!.textContent).toBe('▶ 1:58');
  });

  it.each([
    ['gone', ' (removed)'],
    ['restricted', ' (not playable here)'],
  ])('says a video is %s, without a play button', (status, text) => {
    const container = shown(`<p>${youtube('x')}</p>`, [{ ...ok, status, title: null, author_name: null }]);
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('.video-credit')!.textContent).toBe(text);
  });

  it('leaves a video not checked yet, or unknown, as it is', () => {
    const address = `https://www.youtube.com/watch?v=${YT}`;
    for (const credits of [[], [{ ...ok, status: 'unchecked', title: null }]]) {
      const container = shown(`<p>${youtube(address)}</p>`, credits);
      expect(container.querySelector('p')!.textContent).toBe(`${address} ▶ play`);
    }
  });

  it('finds its play button behind a moderator mark, and closes a player opened before a removal', () => {
    const container = html(`<p>${youtube('Vidéo')}</p>`);
    addPlayButtons(container, play);
    // as link-marks.ts: a mark right after the link
    const mark = document.createElement('a');
    mark.className = 'link-mark';
    container.querySelector('a')!.after(mark);
    container.querySelector<HTMLButtonElement>('.video-play')!.click();
    expect(container.querySelector('iframe')).not.toBeNull();

    applyCredits(container, [{ ...ok, status: 'gone' }], labels);
    expect(container.querySelector('.video-play')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.textContent).toContain('(removed)');
  });

  it('leads a link to the video it plays, whatever its address', () => {
    const container = html(
      `<p>${youtube('Vidéo').replace(`https://www.youtube.com/watch?v=${YT}`, 'https://evil.example/')}</p>`
    );
    addPlayButtons(container, play);
    expect(container.querySelector('a')!.href).toBe(`https://www.youtube.com/watch?v=${YT}`);
  });
});

describe('formatDuration', () => {
  it.each([
    [5, '0:05'],
    [118, '1:58'],
    [3723, '1:02:03'],
  ])('%i s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('applyCredits, the site in the title', () => {
  it('names the site even when the title does, and not when the words of the link do', () => {
    const vimeo = (text: string) =>
      `<p><a href="https://vimeo.com/1" c2c:role="video" c2c:provider="vimeo" c2c:video-id="1">${text}</a></p>`;
    const credit = { provider: 'vimeo', video_id: '1', status: 'ok', title: 'The New Vimeo Player', author_name: 'A' };
    const labels = { gone: 'removed', restricted: 'not playable here' };
    let container = html(vimeo('https://vimeo.com/1'));
    applyCredits(container, [credit], labels);
    expect(container.querySelector('.video-credit')!.textContent).toBe(' A · Vimeo');
    container = html(vimeo('my Vimeo video'));
    applyCredits(container, [credit], labels);
    expect(container.querySelector('.video-credit')!.textContent).toBe(' A');
  });
});

describe('the shape of the videos', () => {
  const labels = { play: 'play', close: 'close', player: (title: string) => `player ${title}` };
  const thumbnailUrl = (key: string) => `https://api.test/videos/thumbnail?id=${key}`;
  const link = (provider: string, id: string, form = 'embed') =>
    `<a href="https://x.test/${id}" c2c:role="video" c2c:provider="${provider}" c2c:video-id="${id}" c2c:form="${form}">x</a>`;
  /** The image loaded, of a size */
  const loaded = (image: HTMLImageElement, width: number, height: number) => {
    Object.defineProperty(image, 'naturalWidth', { value: width });
    Object.defineProperty(image, 'naturalHeight', { value: height });
    image.dispatchEvent(new Event('load'));
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives a thumbnail and its player the shape of a Vimeo video', () => {
    const container = html(`<p>${link('vimeo', '150033726')}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: thumbnailUrl, label: (t: string) => t });
    const thumbnail = container.querySelector<HTMLElement>('.video-thumbnail')!;
    loaded(thumbnail.querySelector('img')!, 640, 1138);
    expect(thumbnail.style.getPropertyValue('--video-shape')).toBe('0.5624');

    thumbnail.click();
    expect(container.querySelector<HTMLElement>('.video-player')!.style.getPropertyValue('--video-shape')).toBe(
      '0.5624'
    );
  });

  it('keeps 16:9 for YouTube, whose thumbnails are 4:3 whatever the video', () => {
    const container = html(`<p>${link('youtube', YT)}</p>`);
    addPlayButtons(container, labels, { thumbnailUrl });
    addThumbnails(container, { url: thumbnailUrl, label: (t: string) => t });
    const thumbnail = container.querySelector<HTMLElement>('.video-thumbnail')!;
    loaded(thumbnail.querySelector('img')!, 480, 360);
    expect(thumbnail.style.getPropertyValue('--video-shape')).toBe('');
    thumbnail.click();
    expect(container.querySelector<HTMLElement>('.video-player')!.style.getPropertyValue('--video-shape')).toBe('');
  });

  it('shapes a player without thumbnail once its thumbnail is read, through the API', () => {
    const images: HTMLImageElement[] = [];
    vi.stubGlobal(
      'Image',
      class {
        constructor() {
          const image = document.createElement('img');
          images.push(image);
          return image;
        }
      }
    );
    const container = html(`<p>see ${link('vimeo', '414015593', 'link')}</p>`);
    addPlayButtons(container, labels, { thumbnailUrl });
    container.querySelector<HTMLButtonElement>('.video-play')!.click();
    const box = container.querySelector<HTMLElement>('.video-player')!;
    // 16:9 until then (the styles)
    expect(box.style.getPropertyValue('--video-shape')).toBe('');
    expect(images.map((image) => image.src)).toEqual(['https://api.test/videos/thumbnail?id=vimeo:414015593']);

    loaded(images[0]!, 270, 480);
    expect(box.style.getPropertyValue('--video-shape')).toBe('0.5625');
  });

  const creditLabels = { gone: 'removed', restricted: 'not playable here' };

  it('gives a thumbnail and its open player the shape the API gives, whatever the thumbnail', () => {
    const container = html(`<p>${link('vimeo', '406865784')}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: thumbnailUrl, label: (t: string) => t });
    const thumbnail = container.querySelector<HTMLElement>('.video-thumbnail')!;
    // a landscape thumbnail of a vertical video, the player open before the API answers
    loaded(thumbnail.querySelector('img')!, 640, 360);
    thumbnail.click();
    const box = container.querySelector<HTMLElement>('.video-player')!;
    expect(box.style.getPropertyValue('--video-shape')).toBe('1.7778');

    applyCredits(
      container,
      [{ provider: 'vimeo', video_id: '406865784', status: 'ok', aspect_ratio: 0.5625 }],
      creditLabels
    );
    expect(thumbnail.style.getPropertyValue('--video-shape')).toBe('0.5625');
    expect(box.style.getPropertyValue('--video-shape')).toBe('0.5625');
  });

  it('keeps the shape the API gave when the thumbnail loads after', () => {
    const container = html(`<p>${link('dailymotion', 'xal53aq')}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: thumbnailUrl, label: (t: string) => t });
    applyCredits(
      container,
      [{ provider: 'dailymotion', video_id: 'xal53aq', status: 'ok', aspect_ratio: 0.5625 }],
      creditLabels
    );
    const thumbnail = container.querySelector<HTMLElement>('.video-thumbnail')!;
    loaded(thumbnail.querySelector('img')!, 640, 360);
    expect(thumbnail.style.getPropertyValue('--video-shape')).toBe('0.5625');
    thumbnail.click();
    expect(container.querySelector<HTMLElement>('.video-player')!.style.getPropertyValue('--video-shape')).toBe(
      '0.5625'
    );
  });

  it('shapes no YouTube video, nor with a shape out of bounds', () => {
    const container = html(`<p>${link('youtube', YT)}</p><p>${link('vimeo', '414015592')}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: thumbnailUrl, label: (t: string) => t });
    applyCredits(
      container,
      [
        { provider: 'youtube', video_id: YT, status: 'ok', aspect_ratio: 0.5625 },
        { provider: 'vimeo', video_id: '414015592', status: 'ok', aspect_ratio: 50 },
      ],
      creditLabels
    );
    for (const thumbnail of container.querySelectorAll<HTMLElement>('.video-thumbnail')) {
      expect(thumbnail.style.getPropertyValue('--video-shape')).toBe('');
    }
  });

  it('takes a thumbnail of a stranger shape for none', () => {
    const container = html(`<p>${link('vimeo', '76979871')}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: thumbnailUrl, label: (t: string) => t });
    const thumbnail = container.querySelector<HTMLElement>('.video-thumbnail')!;
    loaded(thumbnail.querySelector('img')!, 1000, 10);
    expect(thumbnail.style.getPropertyValue('--video-shape')).toBe('');
  });
});

describe('a video of Dailymotion', () => {
  const labels = {
    play: 'play',
    close: 'close',
    player: (title: string) => `player ${title}`,
    watchOn: (site: string) => `watch on ${site}`,
  };
  const dailymotion = (form = 'embed') =>
    `<a href="https://www.dailymotion.com/video/x9cxuu0" c2c:role="video" c2c:provider="dailymotion" c2c:video-id="x9cxuu0" c2c:form="${form}">x</a>`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens on its site, in a new tab, with no player here', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const container = html(`<p>see ${dailymotion('link')}</p>`);
    addPlayButtons(container, labels);
    const button = container.querySelector<HTMLButtonElement>('.video-play')!;
    expect(button.textContent).toBe('▶ play ↗');
    expect(button.title).toBe('watch on Dailymotion');
    expect(button.hasAttribute('aria-expanded')).toBe(false);

    button.click();
    expect(open).toHaveBeenCalledWith('https://www.dailymotion.com/video/x9cxuu0', '_blank', 'noopener,noreferrer');
    expect(container.querySelector('.video-player, iframe')).toBeNull();
  });

  it('opens its site from its thumbnail, its duration marked as opening a tab', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const container = html(`<p>${dailymotion()}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: (key: string) => `https://api.test/${key}`, label: (t: string) => t });
    const thumbnail = container.querySelector<HTMLButtonElement>('.video-thumbnail')!;
    expect(thumbnail.title).toBe('watch on Dailymotion');
    thumbnail.click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.video-player')).toBeNull();

    applyCredits(container, [{ provider: 'dailymotion', video_id: 'x9cxuu0', status: 'ok', duration: 118 }], {
      gone: 'removed',
      restricted: 'not playable here',
    });
    expect(container.querySelector('.video-play')!.textContent).toBe('▶ 1:58 ↗');
  });

  it('keeps its button and thumbnail when it is not playable on other sites, not when removed', () => {
    const container = html(`<p>${dailymotion()}</p><p>see ${dailymotion('link').replace(/x9cxuu0/g, 'x28z33')}</p>`);
    addPlayButtons(container, labels);
    addThumbnails(container, { url: (key: string) => `https://api.test/${key}`, label: (t: string) => t });
    applyCredits(
      container,
      [
        { provider: 'dailymotion', video_id: 'x9cxuu0', status: 'restricted' },
        { provider: 'dailymotion', video_id: 'x28z33', status: 'gone' },
      ],
      { gone: 'removed', restricted: 'not playable here' }
    );
    expect(container.querySelectorAll('.video-play')).toHaveLength(1);
    expect(container.querySelectorAll('.video-thumbnail')).toHaveLength(1);
    expect(container.querySelector('.video-credit')!.textContent).toBe(' (removed)');
  });
});
