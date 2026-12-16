import { describe, expect, it } from 'vitest';

import {
  addPlayButtons,
  canonicalUrl,
  linkOfEmbed,
  parseEmbedSrc,
  playerUrl,
  readVideoLink,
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
    expect(button.textContent).toBe('✕ close');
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
