/**
 * The layout blocks of the texts (v6_api #3058): cards, columns, tabs and modules, with which the members lay out a
 * page of the wiki (the Itinévert page...) without any change of code. The API cooks them as:
 *
 *     <div c2c:role="cards"><p><a …>Title</a> description<br><a …>…</a></p></div>
 *     <div c2c:role="columns"><div c2c:role="column">…</div>…</div>
 *     <div c2c:role="tabs"><div c2c:role="tab" c2c:label="Day outings">…</div>…</div>
 *     <div c2c:role="module" c2c:module="outings" c2c:options="count=3"></div>
 *
 * The columns are only styled (Markdown.vue). Each line of a cards block becomes a card, in the order written
 * (layoutCards), the tabs get their buttons (layoutTabs), and the modules are filled by the components of
 * markdown-modules.ts (readModules).
 */

/** What a card leads to, for the icon of its thumbnail */
export type CardKind = 'video' | 'forum' | 'article' | 'outing' | 'route' | 'document' | 'link' | 'text';

// the documents of the internal links ([[articles/12|…]]) with a kind of their own
const DOCUMENT_KINDS: Record<string, CardKind> = { articles: 'article', outings: 'outing', routes: 'route' };

const FORUM_HOST = 'forum.camptocamp.org';

/** The kind of a card, from its link */
export function cardKind(link: HTMLAnchorElement | null): CardKind {
  if (!link) {
    return 'text';
  }
  if (link.getAttribute('c2c:role') === 'video') {
    return 'video';
  }
  if (link.getAttribute('c2c:role') === 'internal-link') {
    return DOCUMENT_KINDS[link.getAttribute('c2c:document-type') ?? ''] ?? 'document';
  }
  try {
    if (new URL(link.getAttribute('href') ?? '', 'https://www.camptocamp.org').hostname === FORUM_HOST) {
      return 'forum';
    }
  } catch {
    // an address that does not parse: a plain link
  }
  return 'link';
}

/** Whether a node shows something: some text, or an image (itself or inside it) */
function hasVisibleContent(node: Node): boolean {
  return (
    !!node.textContent?.trim() ||
    node instanceof HTMLImageElement ||
    (node instanceof Element && !!node.querySelector('img'))
  );
}

/** The lines of a cards block: the nodes between its line breaks and paragraphs, without the blank ones */
function cardLines(block: Element): Node[][] {
  const lines: Node[][] = [];
  let line: Node[] = [];
  const end = () => {
    if (line.some(hasVisibleContent)) {
      lines.push(line);
    }
    line = [];
  };
  for (const child of Array.from(block.childNodes)) {
    // a paragraph: its lines; any other element (a list, an image): a card of its own
    if (child instanceof HTMLParagraphElement) {
      for (const node of Array.from(child.childNodes)) {
        if (node instanceof HTMLBRElement) {
          end();
        } else {
          line.push(node);
        }
      }
      end();
    } else if (child instanceof HTMLUListElement || child instanceof HTMLOListElement) {
      for (const item of Array.from(child.children)) {
        line.push(...Array.from(item.childNodes));
        end();
      }
    } else {
      line.push(child);
      if (child instanceof Element) {
        end();
      }
    }
  }
  end();
  return lines;
}

export interface CardOptions {
  /** The thumbnail of the video of a link, if any (through the API) */
  thumbnailUrl?: (link: HTMLAnchorElement) => string | null;
  /** The icon (an SVG) of the thumbnail of each kind of card */
  icons?: Partial<Record<CardKind, string>>;
  /** Plays the video of a link (its play button), from a click on its thumbnail */
  play?: (link: HTMLAnchorElement) => void;
  /** Whether the card of a link shows the preview of its document (a photo band, filled by Markdown.vue) */
  preview?: (link: HTMLAnchorElement) => boolean;
  /** The buttons of a row of cards too long for the page: their names and icons (SVG) */
  scroll?: { previous: string; next: string; previousIcon: string; nextIcon: string };
}

// the narrowest card, in rem, and the gap between two (Markdown.vue): as the cards of the outings of the modules
const CARD_MIN_WIDTH = 16;
const CARD_GAP = 0.75;
// of a row that scrolls on a phone, the part of the next card shown: there are more
const NEXT_CARD_PART = 0.35;

/**
 * Turns a cards block whose cards do not fit on one line into a row that scrolls (to the side, by a swipe, the
 * trackpad, the keyboard or the buttons on its sides), else leaves it a grid. Done again when its width changes.
 */
function scrollingRow(block: HTMLElement, options: CardOptions, observer: ResizeObserver | null) {
  const row = document.createElement('div');
  row.className = 'markdown-cards';
  block.replaceWith(row);
  row.append(block);
  if (!options.scroll) {
    return;
  }
  const button = (side: 'previous' | 'next') => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `markdown-cards-${side}`;
    element.setAttribute('aria-label', options.scroll![side]);
    element.title = options.scroll![side];
    element.innerHTML = options.scroll![`${side}Icon`];
    element.hidden = true;
    element.addEventListener('click', () => {
      const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      block.scrollBy({
        left: (side === 'next' ? 1 : -1) * block.clientWidth * 0.9,
        behavior: smooth ? 'smooth' : 'auto',
      });
    });
    return element;
  };
  const previous = button('previous');
  const next = button('next');
  row.append(previous, next);
  // the buttons of the sides with cards left to see only
  const update = () => {
    const scrolls = block.classList.contains('is-scrolling');
    previous.hidden = !scrolls || block.scrollLeft <= 1;
    next.hidden = !scrolls || block.scrollLeft + block.clientWidth >= block.scrollWidth - 1;
  };
  block.addEventListener('scroll', update, { passive: true });
  rows.set(row, () => {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const width = row.clientWidth;
    const fit = Math.max(1, Math.floor((width + CARD_GAP * rem) / ((CARD_MIN_WIDTH + CARD_GAP) * rem)));
    const scrolls = width > 0 && block.children.length > fit;
    block.classList.toggle('is-scrolling', scrolls);
    // the cards it shows at once: as many as a grid has columns, so as wide as the cards of the other blocks and modules;
    // on a phone, one card and a part of the next, the sign there are more
    block.style.setProperty('--markdown-cards-shown', String(fit > 1 ? fit : 1 + NEXT_CARD_PART));
    update();
  });
  rows.get(row)!();
  observer?.observe(row);
}

// how each row of cards lays itself out again, when its width changes
const rows = new WeakMap<Element, () => void>();

// the kinds of the cards to look at: a block holding one of them shows a thumbnail on each of its cards
const MEDIA_KINDS: ReadonlySet<CardKind> = new Set(['video', 'forum']);

/** The thumbnail of a card: the image of its video, else the icon of its kind on its colour */
function thumbnailOf(kind: CardKind, link: HTMLAnchorElement | null, options: CardOptions): HTMLElement {
  const thumbnail = document.createElement('div');
  thumbnail.className = 'markdown-card-thumbnail';
  thumbnail.setAttribute('aria-hidden', 'true');
  const showIcon = () => {
    thumbnail.innerHTML = options.icons?.[kind] ?? '';
  };
  const url = kind === 'video' && link ? options.thumbnailUrl?.(link) : null;
  if (!url || !link) {
    showIcon();
    return thumbnail;
  }
  const image = document.createElement('img');
  image.src = url;
  image.alt = '';
  image.loading = 'lazy';
  // a video without a thumbnail (removed, private): the icon
  image.addEventListener('error', () => {
    thumbnail.classList.remove('has-image');
    showIcon();
  });
  thumbnail.classList.add('has-image');
  thumbnail.append(image);
  // the play button is the one of the link, for the keyboard and the screen readers: the image only helps the mouse
  thumbnail.addEventListener('click', () => options.play?.(link));
  return thumbnail;
}

/**
 * Turns each line of the cards blocks into a card: its first link (title of the card, kept as it is, so that a video
 * still plays and an internal link still opens in the page), and the rest of the line as its description.
 *
 * A block holding a video or a topic of the forum (the films and events to look at) shows a thumbnail on each card: the
 * image of the video, else the icon of the kind of the card. The others (towns, articles) show their text only.
 */
export function layoutCards(container: HTMLElement, options: CardOptions = {}): () => void {
  // jsdom has none
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => entries.forEach(({ target }) => rows.get(target)?.()));
  for (const block of container.querySelectorAll<HTMLElement>('div[c2c\\:role=cards]')) {
    const parts = cardLines(block).map((line) => {
      const card = document.createElement('div');
      const nodes = line;
      // the first link in document order, whether it is a node of the line or inside one (bold, italic)
      let titleNode: Node | undefined;
      let link: HTMLAnchorElement | null = null;
      for (const node of nodes) {
        const found =
          node instanceof HTMLAnchorElement ? node : node instanceof Element ? node.querySelector('a') : null;
        if (found) {
          titleNode = node;
          link = found;
          break;
        }
      }
      const kind = cardKind(link);
      card.className = `markdown-card is-${kind}`;

      const body = document.createElement('div');
      body.className = 'markdown-card-body';

      if (titleNode) {
        const title = document.createElement('span');
        title.className = 'markdown-card-title';
        // the link with its formatting
        title.append(titleNode);
        body.append(title);
        const description = nodes.filter((node) => node !== titleNode);
        if (description.some(hasVisibleContent)) {
          const text = document.createElement('span');
          text.className = 'markdown-card-description';
          text.append(...description);
          // the dash or colon written between the link and its description
          if (text.firstChild?.nodeType === Node.TEXT_NODE) {
            text.firstChild.textContent = text.firstChild.textContent!.replace(/^[\s:–—-]+/, '');
          }
          body.append(text);
        }
      } else {
        const text = document.createElement('span');
        text.className = 'markdown-card-title';
        text.append(...nodes);
        body.append(text);
      }
      card.append(body);
      return { card, kind, link };
    });
    const previewed = (link: HTMLAnchorElement | null) => !!link && !!options.preview?.(link);
    const withThumbnails = parts.some(({ kind, link }) => MEDIA_KINDS.has(kind) || previewed(link));
    block.classList.toggle('has-thumbnails', withThumbnails);
    for (const { card, kind, link } of parts) {
      let band: HTMLElement;
      if (previewed(link)) {
        card.classList.add('has-preview');
        band = document.createElement('div');
        band.className = 'markdown-card-photo';
        band.setAttribute('aria-hidden', 'true');
      } else if (withThumbnails) {
        band = thumbnailOf(kind, link, options);
      } else {
        continue;
      }
      card.prepend(band);
    }
    block.replaceChildren(...parts.map(({ card }) => card));
    scrollingRow(block, options, observer);
  }
  return () => observer?.disconnect();
}

export type TabLabels = { tabs: string };

let tabsCount = 0;

/** Gives each tabs block its buttons; the first tab is shown */
export function layoutTabs(container: HTMLElement, labels: TabLabels) {
  for (const block of container.querySelectorAll<HTMLElement>('div[c2c\\:role=tabs]')) {
    const panels = Array.from(block.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.getAttribute('c2c:role') === 'tab'
    );
    if (!panels.length) {
      continue;
    }
    const prefix = `markdown-tabs-${++tabsCount}`;
    const list = document.createElement('div');
    list.className = 'markdown-tablist';
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', labels.tabs);

    const buttons = panels.map((panel, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `${prefix}-tab-${i}`;
      button.className = 'markdown-tab';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', `${prefix}-panel-${i}`);
      button.textContent = panel.getAttribute('c2c:label') ?? '';
      panel.id = `${prefix}-panel-${i}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
      panel.tabIndex = 0;
      return button;
    });

    const select = (index: number, focus = false) => {
      buttons.forEach((button, i) => {
        const selected = i === index;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
        panels[i].hidden = !selected;
      });
      if (focus) {
        buttons[index].focus();
      }
    };
    buttons.forEach((button, i) => {
      button.addEventListener('click', () => select(i));
      // the keys of the tabs pattern (WAI-ARIA)
      button.addEventListener('keydown', (event) => {
        const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: buttons.length - 1 }[event.key];
        if (next !== undefined) {
          event.preventDefault();
          select((next + buttons.length) % buttons.length, true);
        }
      });
    });
    list.append(...buttons);
    block.prepend(list);
    select(0);
  }
}

/** A module of a text: the element it fills, its name and its options (`count=3` gives { count: '3' }) */
export type ModuleSlot = { element: HTMLElement; name: string; options: Record<string, string> };

const OPTION_RE = /^([a-z][a-z0-9_-]{0,30})=([\w-]{1,60})$/;

export function readModules(container: HTMLElement): ModuleSlot[] {
  return Array.from(container.querySelectorAll<HTMLElement>('div[c2c\\:role=module]')).map((element) => {
    const options: Record<string, string> = {};
    for (const option of (element.getAttribute('c2c:options') ?? '').split(/\s+/)) {
      const match = OPTION_RE.exec(option);
      if (match) {
        options[match[1]] = match[2];
      }
    }
    return { element, name: element.getAttribute('c2c:module') ?? '', options };
  });
}
