import { describe, expect, it, vi } from 'vitest';

import { cardKind, layoutCards, layoutTabs, readModules } from './layout-blocks';

const containerOf = (html: string) => {
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);
  return container;
};

describe('layoutCards', () => {
  const html =
    '<div c2c:role="cards"><p>' +
    '<a c2c:role="video" href="https://www.youtube.com/watch?v=abc">Film</a> — a video<br>' +
    '<a href="https://forum.camptocamp.org/t/1">Challenge</a>: until June<br>' +
    '<a c2c:role="internal-link" c2c:document-type="articles" c2c:document-id="1">Our impact</a><br>' +
    '<a c2c:role="internal-link" c2c:document-type="outings" c2c:document-id="2">Day out</a> - nice<br>' +
    '<a href="https://example.org/">Elsewhere</a><br>' +
    'Only some text' +
    '</p></div>';

  it('makes a card of each line, in the order written, with its kind', () => {
    const container = containerOf(html);
    layoutCards(container);
    const cards = Array.from(container.querySelectorAll('.markdown-card'));

    expect(cards.map((card) => card.className)).toEqual([
      'markdown-card is-video',
      'markdown-card is-forum',
      'markdown-card is-article',
      'markdown-card is-outing',
      'markdown-card is-link',
      'markdown-card is-text',
    ]);
  });

  it('keeps the link itself in the title, and the description without the dash or colon', () => {
    const container = containerOf(html);
    const forum = container.querySelector('a[href="https://forum.camptocamp.org/t/1"]');
    layoutCards(container);
    const cards = container.querySelectorAll('.markdown-card');

    expect(cards[1].querySelector('.markdown-card-title a')).toBe(forum);
    expect(cards[0].querySelector('.markdown-card-description')?.textContent).toBe('a video');
    expect(cards[1].querySelector('.markdown-card-description')?.textContent).toBe('until June');
    expect(cards[3].querySelector('.markdown-card-description')?.textContent).toBe('nice');
    expect(cards[2].querySelector('.markdown-card-description')).toBeNull();
    // a line without link is its own title
    expect(cards[5].querySelector('.markdown-card-title')?.textContent).toBe('Only some text');
    expect(cards[5].querySelector('a')).toBeNull();
  });

  it('makes cards of the items of a list, and ignores the blank lines', () => {
    const container = containerOf(
      '<div c2c:role="cards"><ul><li><a href="https://example.org/">A</a> first</li><li>B</li></ul><p><br></p></div>'
    );
    layoutCards(container);

    expect(container.querySelectorAll('.markdown-card')).toHaveLength(2);
  });

  it('takes the first link in document order as the title, with its formatting', () => {
    const container = containerOf(
      '<div c2c:role="cards"><p><strong><a href="/a">A</a></strong> description <a href="/b">B</a></p></div>'
    );
    layoutCards(container);

    expect(container.querySelector('.markdown-card-title')?.innerHTML).toBe('<strong><a href="/a">A</a></strong>');
    expect(container.querySelector('.markdown-card-description')?.innerHTML).toContain('<a href="/b">B</a>');
  });

  it('keeps the lines with an image only, and the image after a link', () => {
    const container = containerOf(
      '<div c2c:role="cards"><p><img src="/a.png"><br><a href="/b">B</a> <img src="/c.png"><br><br> </p></div>'
    );
    layoutCards(container);
    const cards = Array.from(container.querySelectorAll('.markdown-card'));

    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector('img')).not.toBeNull();
    expect(cards[1].querySelector('.markdown-card-description img')).not.toBeNull();
  });

  it('shows a thumbnail on each card of a block holding a video or a topic of the forum', () => {
    const container = containerOf(html);
    const play = vi.fn();
    layoutCards(container, {
      thumbnailUrl: () => '/videos/thumbnail?id=youtube:abc',
      icons: { forum: '<svg class="forum-icon"></svg>' },
      play,
    });
    const cards = Array.from(container.querySelectorAll<HTMLElement>('.markdown-card'));

    expect(container.querySelector('div[c2c\\:role=cards]')?.classList.contains('has-thumbnails')).toBe(true);
    const video = cards[0].querySelector<HTMLElement>('.markdown-card-thumbnail')!;
    expect(video.querySelector('img')?.getAttribute('src')).toBe('/videos/thumbnail?id=youtube:abc');
    expect(video.getAttribute('aria-hidden')).toBe('true');
    video.click();
    expect(play).toHaveBeenCalledWith(cards[0].querySelector('a[c2c\\:role=video]'));
    expect(cards[1].querySelector('.markdown-card-thumbnail .forum-icon')).not.toBeNull();
    // the icon of its kind, once the image of the video fails
    video.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(video.querySelector('img')).toBeNull();
  });

  it('shows no thumbnail on the cards of a block without video nor forum', () => {
    const container = containerOf(
      '<div c2c:role="cards"><p><a c2c:role="internal-link" c2c:document-type="articles">Town</a></p></div>'
    );
    layoutCards(container, { icons: { article: '<svg></svg>' } });

    expect(container.querySelector('.markdown-card-thumbnail')).toBeNull();
    expect(container.querySelector('.markdown-card')?.children).toHaveLength(1);
  });

  it('gives a photo band to the cards whose document shows its preview', () => {
    const container = containerOf(
      '<div c2c:role="cards"><p>' +
        '<a c2c:role="internal-link" c2c:document-type="articles" c2c:document-id="1">Grenoble</a><br>' +
        '<a href="https://example.org/">Elsewhere</a>' +
        '</p></div>'
    );
    layoutCards(container, { preview: (link) => link.getAttribute('c2c:role') === 'internal-link' });
    const cards = Array.from(container.querySelectorAll('.markdown-card'));

    expect(cards[0].classList.contains('has-preview')).toBe(true);
    expect(cards[0].firstElementChild?.className).toBe('markdown-card-photo');
    expect(cards[1].classList.contains('has-preview')).toBe(false);
  });

  it('wraps each block in a row with the buttons to scroll it, hidden while its cards fit', () => {
    const container = containerOf(html);
    const stop = layoutCards(container, {
      scroll: { previous: 'Previous', next: 'Next', previousIcon: '<svg></svg>', nextIcon: '<svg></svg>' },
    });
    const row = container.querySelector('.markdown-cards')!;

    expect(row.firstElementChild?.getAttribute('c2c:role')).toBe('cards');
    const buttons = Array.from(row.querySelectorAll('button'));
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Previous', 'Next']);
    // jsdom lays nothing out: no width, so a grid
    expect(buttons.every((button) => button.hidden)).toBe(true);
    expect(row.firstElementChild?.classList.contains('is-scrolling')).toBe(false);
    stop();
  });

  it.each([
    // a phone: one card and a part of the next, never a card wider than the row
    [360, '1.35'],
    // four cards of 16rem fit: four, as wide as the cards of the outings
    [1100, '4'],
  ])('shows the cards of a row %ipx wide that scrolls %s at a time', (width, shown) => {
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    const container = containerOf(html);
    const stop = layoutCards(container, {
      scroll: { previous: 'Previous', next: 'Next', previousIcon: '<svg></svg>', nextIcon: '<svg></svg>' },
    });
    const block = container.querySelector<HTMLElement>('.markdown-cards > [c2c\\:role="cards"]')!;

    expect(block.classList.contains('is-scrolling')).toBe(true);
    expect(block.style.getPropertyValue('--markdown-cards-shown')).toBe(shown);
    stop();
    clientWidth.mockRestore();
  });

  it('knows the kind of a link', () => {
    expect(cardKind(null)).toBe('text');
    const link = (attributes: string) => {
      const holder = document.createElement('div');
      holder.innerHTML = `<a ${attributes}>x</a>`;
      return holder.firstElementChild as HTMLAnchorElement;
    };
    expect(cardKind(link('c2c:role="internal-link" c2c:document-type="routes"'))).toBe('route');
    expect(cardKind(link('c2c:role="internal-link" c2c:document-type="waypoints"'))).toBe('document');
    expect(cardKind(link('href="https://forum.camptocamp.org.evil.org/t/1"'))).toBe('link');
    expect(cardKind(link('href="https://forum.camptocamp.org/t/1"'))).toBe('forum');
    expect(cardKind(link(''))).toBe('link');
  });
});

describe('layoutTabs', () => {
  const html =
    '<div c2c:role="tabs"><div c2c:label="Day outings" c2c:role="tab"><p>A</p></div>' +
    '<div c2c:label="Trips" c2c:role="tab"><p>B</p></div><div c2c:label="Events" c2c:role="tab"><p>C</p></div></div>';

  const press = (button: Element, key: string) =>
    button.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  it('adds the buttons of the tabs, the first one selected', () => {
    const container = containerOf(html);
    layoutTabs(container, { tabs: 'Tabs' });
    const buttons = Array.from(container.querySelectorAll('button[role=tab]'));
    const panels = Array.from(container.querySelectorAll<HTMLElement>('[role=tabpanel]'));

    expect(container.querySelector('[role=tablist]')?.getAttribute('aria-label')).toBe('Tabs');
    expect(buttons.map((button) => button.textContent)).toEqual(['Day outings', 'Trips', 'Events']);
    expect(buttons.map((button) => button.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(panels.map((panel) => panel.hidden)).toEqual([false, true, true]);
    expect(buttons[1].getAttribute('aria-controls')).toBe(panels[1].id);
    expect(panels[1].getAttribute('aria-labelledby')).toBe(buttons[1].id);
  });

  it('shows the panel of the tab clicked', () => {
    const container = containerOf(html);
    layoutTabs(container, { tabs: 'Tabs' });
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button[role=tab]'));
    const panels = Array.from(container.querySelectorAll<HTMLElement>('[role=tabpanel]'));
    buttons[1].click();

    expect(panels.map((panel) => panel.hidden)).toEqual([true, false, true]);
    expect(buttons.map((button) => button.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(buttons.map((button) => button.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('follows the arrow keys, Home and End', () => {
    const container = containerOf(html);
    layoutTabs(container, { tabs: 'Tabs' });
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button[role=tab]'));
    const selected = () => buttons.findIndex((button) => button.getAttribute('aria-selected') === 'true');

    press(buttons[0], 'ArrowRight');
    expect(selected()).toBe(1);
    expect(document.activeElement).toBe(buttons[1]);
    press(buttons[1], 'End');
    expect(selected()).toBe(2);
    press(buttons[2], 'ArrowRight');
    expect(selected()).toBe(0);
    press(buttons[0], 'ArrowLeft');
    expect(selected()).toBe(2);
    press(buttons[2], 'Home');
    expect(selected()).toBe(0);
  });

  it('leaves alone the tabs block without tab', () => {
    const container = containerOf('<div c2c:role="tabs"><p>nothing</p></div>');
    layoutTabs(container, { tabs: 'Tabs' });

    expect(container.querySelector('[role=tablist]')).toBeNull();
  });
});

describe('readModules', () => {
  it('reads the name and the options of the modules, in the order written', () => {
    const container = containerOf(
      '<div c2c:role="module" c2c:module="search"></div>' +
        '<div c2c:role="tabs"><div c2c:label="A" c2c:role="tab">' +
        '<div c2c:role="module" c2c:module="trips" c2c:options="count=3 days=2"></div></div></div>'
    );
    const slots = readModules(container);

    expect(slots.map((slot) => slot.name)).toEqual(['search', 'trips']);
    expect(slots[0].options).toEqual({});
    expect(slots[1].options).toEqual({ count: '3', days: '2' });
    expect(slots[1].element).toBe(container.querySelectorAll('div[c2c\\:role=module]')[1]);
  });

  it('ignores the invalid options', () => {
    const container = containerOf(
      '<div c2c:role="module" c2c:module="x" c2c:options="count=3 bad =1 a=b=c ok=a-b <b>=1 UP=1 tag=two words"></div>'
    );

    expect(readModules(container)[0].options).toEqual({ count: '3', ok: 'a-b', tag: 'two' });
  });
});
