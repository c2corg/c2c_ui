import { flushPromises, mount } from '@vue/test-utils';
import { register } from 'swiper/element';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, effectScope, ref } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import ImageViewer from './ImageViewer.vue';

import { useEscapeLayer } from '@/js/composables/escape-layer';
import {
  registerImageViewer,
  type ImageViewer as ImageViewerApi,
  type ViewerImage,
} from '@/js/vue-plugins/image-viewer';

// jsdom has no Element.part (CSS shadow parts), that Swiper 10+ fills in with part.add() when it renders
if (!('part' in Element.prototype)) {
  Object.defineProperty(Element.prototype, 'part', {
    get(this: Element) {
      return {
        add: (token: string) => this.setAttribute('part', `${this.getAttribute('part') ?? ''} ${token}`.trim()),
      };
    },
  });
}

register();

// '@/js/config' reads CAMPTOCAMP_CONFIG, a constant injected by Vite (see vite.config.ts)
const config = vi.hoisted(() => ({
  urls: { api: 'https://api.example.org', media: 'https://media.example.org', modernThumbnailsTimestamp: 0 },
}));
vi.mock('@/js/config', () => ({ default: config }));

// the image as its edit form gets it, and its save: the API is not called
const imageTitle = vi.hoisted(() => ({
  loadEditableImage: vi.fn(),
  saveImageTitle: vi.fn(),
}));
vi.mock('@/js/image-title', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...imageTitle,
}));
vi.mock('@/js/toast', () => ({ toast: vi.fn() }));

// the vertical swipe that closes the viewer, as ZingTouch reports it: jsdom has no touch gestures
const zingTouch = vi.hoisted(() => ({ swipe: null as ((event: unknown) => void) | null }));
vi.mock('zingtouch', () => ({
  default: {
    Region: class {
      bind(_element: Element, _gesture: string, handler: (event: unknown) => void) {
        zingTouch.swipe = handler;
      }
      unbind() {}
    },
  },
}));
const swipe = (currentDirection: number) => zingTouch.swipe!({ detail: { data: [{ currentDirection }] } });

// one router for all the tests: a router listens to the history for good
const router = createRouter({
  history: createWebHistory(),
  routes: [{ path: '/:path(.*)*', component: { template: '<div />' } }],
});
// the router resets itself when the last app using it is unmounted: an app keeps it for all the tests
createApp({ render: () => null })
  .use(router)
  .mount(document.createElement('div'));

const escape = () =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

// the popstate of history.back() comes in a task of its own
const popstate = () => new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));

const image = (id: number) => ({
  document_id: id,
  filename: `1588000000_${id}.jpg`,
  locales: [{ title: `image ${id}` }],
  available_langs: [],
});

type SwiperElement = HTMLElement & {
  swiper: {
    params: { keyboard: { enabled: boolean }; zoom: { enabled: boolean } };
    slideTo(index: number, speed: number): void;
    zoom: { scale: number };
    emit(event: string, ...args: unknown[]): void;
  };
};

// shows image 2 after image 1 was pushed, as the pages do through $imageViewer
// a page of its own for each test
let page = 0;

type User = { isLogged: boolean; isModerator: boolean; id: number | null };
const loggedOut: User = { isLogged: false, isModerator: false, id: null };

async function showViewer({ isMobile = false, shown = image(2) as ViewerImage, user = loggedOut, routed = true } = {}) {
  await router.push(`/articles/${++page}`);
  const wrapper = mount(ImageViewer, {
    attachTo: document.body,
    global: {
      plugins: routed ? [router] : [],
      stubs: {
        DocumentLink: true,
        EditLink: true,
        FaIcon: true,
        ImageInfo: {
          template: '<div />',
          data: () => ({ visible: false }),
          methods: {
            hide(this: { visible: boolean }) {
              this.visible = false;
            },
            toggle(this: { visible: boolean }) {
              this.visible = !this.visible;
            },
          },
        },
      },
      config: {
        globalProperties: {
          $screen: { isMobile },
          $user: user,
          $language: { current: 'fr' },
          $gettext: (text: string) => text,
        } as never,
      },
    },
  });
  const viewer = wrapper.vm as unknown as ImageViewerApi;
  viewer.push(image(1));
  viewer.show(shown);
  await flushPromises();
  return { wrapper, swiperElement: wrapper.find('swiper-container').element as SwiperElement };
}

describe('ImageViewer', () => {
  afterEach(() => registerImageViewer(null));

  it('starts Swiper with the keyboard (arrows) and the zoom enabled', async () => {
    const { wrapper, swiperElement } = await showViewer();

    const { params } = swiperElement.swiper;
    expect(params.keyboard.enabled).toBe(true);
    expect(params.zoom.enabled).toBe(true);
    wrapper.unmount();
  });

  it('shows the title of the active slide', async () => {
    const { wrapper, swiperElement } = await showViewer();
    expect(wrapper.find('.image-viewer-title').text()).toBe('image 2');

    swiperElement.swiper.slideTo(0, 0);
    await flushPromises();

    expect(wrapper.find('.image-viewer-title').text()).toBe('image 1');
    wrapper.unmount();
  });

  describe('wheel', () => {
    let now = 0;
    beforeEach(() => {
      vi.spyOn(performance, 'now').mockImplementation(() => now);
    });
    afterEach(() => vi.restoreAllMocks());

    // a wheel event, so long after the previous one
    const wheel = async (init: WheelEventInit, pause = 500) => {
      now += pause;
      const event = new WheelEvent('wheel', { cancelable: true, ...init });
      window.dispatchEvent(event);
      await flushPromises();
      return event;
    };

    const title = (wrapper: Awaited<ReturnType<typeof showViewer>>['wrapper']) =>
      wrapper.find('.image-viewer-title').text();

    it.each([
      ['down', { deltaY: 100 }, { deltaY: -100 }],
      ['sideways', { deltaX: 100 }, { deltaX: -100 }],
      ['with shift', { deltaY: 100, shiftKey: true }, { deltaY: -100, shiftKey: true }],
    ])('turns the images on a scroll %s, and stays open', async (_name, forward, backward) => {
      const { wrapper } = await showViewer();

      const event = await wheel(backward);
      expect(title(wrapper)).toBe('image 1');
      // the page behind the viewer does not scroll
      expect(event.defaultPrevented).toBe(true);

      await wheel(forward);
      expect(title(wrapper)).toBe('image 2');
      wrapper.unmount();
    });

    it('turns one image for a whole gesture, its inertia included', async () => {
      const { wrapper } = await showViewer({ shown: image(1) });
      (wrapper.vm as unknown as ImageViewerApi).push(image(3));
      await flushPromises();
      const swiperElement = wrapper.find('swiper-container').element as SwiperElement;
      const slideNext = vi.spyOn(swiperElement.swiper as unknown as { slideNext(): void }, 'slideNext');

      for (let i = 0; i < 20; i++) {
        await wheel({ deltaY: 30 }, i ? 16 : 500);
      }
      expect(slideNext).toHaveBeenCalledTimes(1);

      await wheel({ deltaY: 30 });
      expect(slideNext).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    });

    it.each([
      ['a shaky finger', [{ deltaY: 30 }, { deltaY: -1 }, { deltaY: 30 }]],
      [
        'a diagonal scroll',
        [
          { deltaX: 30, deltaY: -28 },
          { deltaX: 28, deltaY: -30 },
        ],
      ],
    ])('turns one image only with %s', async (_name, events) => {
      const { wrapper, swiperElement } = await showViewer({ shown: image(1) });
      const swiper = swiperElement.swiper as unknown as { slideNext(): void; slidePrev(): void };
      const slideNext = vi.spyOn(swiper, 'slideNext');
      const slidePrev = vi.spyOn(swiper, 'slidePrev');

      for (const [i, event] of events.entries()) {
        await wheel(event, i ? 16 : 500);
      }

      expect(slideNext).toHaveBeenCalledTimes(1);
      expect(slidePrev).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('turns back when the scroll changes direction, without a pause', async () => {
      const { wrapper, swiperElement } = await showViewer();
      swiperElement.swiper.slideTo(0, 0);
      await flushPromises();

      await wheel({ deltaY: 30 });
      expect(title(wrapper)).toBe('image 2');
      await wheel({ deltaY: -30 }, 16);
      expect(title(wrapper)).toBe('image 1');
      wrapper.unmount();
    });

    it('turns back on a slow scroll the other way, once it adds up', async () => {
      const { wrapper, swiperElement } = await showViewer();
      swiperElement.swiper.slideTo(0, 0);
      await flushPromises();

      await wheel({ deltaY: 30 });
      await wheel({ deltaY: -10 }, 16);
      await wheel({ deltaY: -10 }, 16);

      expect(title(wrapper)).toBe('image 1');
      wrapper.unmount();
    });

    // the gestures of a trackpad: the fingers speed up, then the momentum slows down, until the next swipe
    const momentumTail = [5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1];
    const swipeThenMomentum = [3, 10, 28, 55, 70, 60, 45, 32, 23, 16, 11, 8, 6, ...momentumTail];

    it.each([
      ['swipes that start during the momentum of the previous one', Array(3).fill(swipeThenMomentum).flat(), 16, 3],
      [
        'swipes that start before the momentum slowed much',
        [...swipeThenMomentum.slice(0, 9), ...Array<number>(18).fill(23), 35, 55, 60],
        16,
        2,
      ],
      ['notches of a mouse wheel', [100, 100, 100], 450, 3],
      ['turns allowed to quick notches of a mouse wheel, one every 400 ms', Array<number>(5).fill(100), 120, 2],
      ['frames that add up two events of the momentum', [...swipeThenMomentum, 12, 4, 3, 6, 2, 2], 16, 1],
      ['a finger that slows down and speeds up again a little', [30, 60, 45, 28, 33, 38, 30], 100, 1],
    ])('turns as many images as there are %s', async (_name, deltas, pause, turns) => {
      const { wrapper, swiperElement } = await showViewer();
      // stubbed: without a layout, Swiper goes past the last image
      const slideNext = vi
        .spyOn(swiperElement.swiper as unknown as { slideNext(): void }, 'slideNext')
        .mockImplementation(() => {});

      for (const [i, deltaY] of deltas.entries()) {
        await wheel({ deltaY }, i ? pause : 500);
      }

      expect(slideNext).toHaveBeenCalledTimes(turns);
      wrapper.unmount();
    });

    it('turns no image again within 400 ms, and drops the swipe made meanwhile', async () => {
      const { wrapper, swiperElement } = await showViewer();
      const slideNext = vi
        .spyOn(swiperElement.swiper as unknown as { slideNext(): void }, 'slideNext')
        .mockImplementation(() => {});

      await wheel({ deltaY: 30 });
      // another gesture, too soon, whose momentum goes on after the 400 ms
      await wheel({ deltaY: 30 }, 250);
      for (let i = 0; i < 12; i++) {
        await wheel({ deltaY: 30 }, 16);
      }
      expect(slideNext).toHaveBeenCalledTimes(1);

      await wheel({ deltaY: 30 });
      expect(slideNext).toHaveBeenCalledTimes(2);
      wrapper.unmount();
    });

    // jsdom has no layout: an image of 800 x 600 in a slide of 1000 x 800, clipped from a zoom of 1.34
    const layOut = (wrapper: Awaited<ReturnType<typeof showViewer>>['wrapper']) => {
      const slide = (
        wrapper.find('swiper-container').element as SwiperElement & { swiper: { slidesEl: Element } }
      ).swiper.slidesEl.querySelector('.swiper-slide-active')!;
      const size = (element: Element, width: number, height: number) =>
        Object.defineProperties(element, {
          offsetWidth: { configurable: true, value: width },
          offsetHeight: { configurable: true, value: height },
        });
      size(slide, 1000, 800);
      size(slide.querySelector('img')!, 800, 600);
      return slide.querySelector<HTMLElement>('.swiper-zoom-container')!;
    };

    it('moves a clipped image instead, up to its edges', async () => {
      const { wrapper, swiperElement } = await showViewer();
      const container = layOut(wrapper);
      swiperElement.swiper.zoom.scale = 2;

      await wheel({ deltaX: 50, deltaY: 80 });
      expect(container.style.transform).toBe('translate3d(-50px, -80px, 0px)');
      expect(title(wrapper)).toBe('image 2');

      // no further than the edges, and no other image from there
      await wheel({ deltaX: -5000, deltaY: -5000 });
      await wheel({ deltaX: -5000 });
      expect(container.style.transform).toBe('translate3d(300px, 200px, 0px)');
      expect(title(wrapper)).toBe('image 2');
      wrapper.unmount();
    });

    it('does not turn the image with the rest of a gesture that moved it', async () => {
      const { wrapper, swiperElement } = await showViewer();
      layOut(wrapper);
      swiperElement.swiper.zoom.scale = 2;
      await wheel({ deltaY: -100 });

      swiperElement.swiper.zoom.scale = 1;
      await wheel({ deltaY: -100 }, 16);

      expect(title(wrapper)).toBe('image 2');
      wrapper.unmount();
    });

    it('does not move the incoming image while the slides are moving', async () => {
      const { wrapper, swiperElement } = await showViewer();
      const container = layOut(wrapper);
      // the zoom is still the one of the image that leaves, until the transition ends
      swiperElement.swiper.zoom.scale = 2;
      (swiperElement.swiper as unknown as { animating: boolean }).animating = true;

      // too short to turn the image, which would change the active slide
      await wheel({ deltaY: -10 });
      await wheel({ ctrlKey: true, deltaY: -50 }, 16);

      expect(container.style.transform).toBe('');
      expect(swiperElement.swiper.zoom.scale).toBe(2);
      wrapper.unmount();
    });

    it('turns a zoomed image that is not clipped', async () => {
      const { wrapper, swiperElement } = await showViewer();
      layOut(wrapper);
      swiperElement.swiper.zoom.scale = 1.2;

      await wheel({ deltaY: -100 });

      expect(title(wrapper)).toBe('image 1');
      wrapper.unmount();
    });

    it('zooms about the centre of the view on a trackpad pinch, and stays open', async () => {
      const { wrapper, swiperElement } = await showViewer();
      const container = layOut(wrapper);

      const event = await wheel({ ctrlKey: true, deltaY: -50 });

      expect(wrapper.find('.image-viewer').exists()).toBe(true);
      expect(swiperElement.swiper.zoom.scale).toBeCloseTo(Math.exp(0.5));
      expect(container.style.transform).toBe('translate3d(0px, 0px, 0px)');
      // the browser does not zoom the page behind the viewer
      expect(event.defaultPrevented).toBe(true);
      wrapper.unmount();
    });
  });

  it('closes on a vertical swipe', async () => {
    const { wrapper } = await showViewer();

    const back = popstate();
    swipe(90);
    await back;
    await flushPromises();

    expect(wrapper.find('.image-viewer').exists()).toBe(false);
    wrapper.unmount();
  });

  it('stays open on a vertical swipe that pans a zoomed image', async () => {
    const { wrapper, swiperElement } = await showViewer();
    swiperElement.swiper.zoom.scale = 2;

    swipe(90);
    swipe(270);
    await flushPromises();

    expect(wrapper.find('.image-viewer').exists()).toBe(true);
    wrapper.unmount();
  });

  it('closes on back, and the page stays', async () => {
    const { wrapper } = await showViewer();
    const historyLength = history.length;
    const afterEach = vi.fn();
    const removeAfterEach = router.afterEach(afterEach);

    history.back();
    await popstate();
    await flushPromises();

    expect(wrapper.find('.image-viewer').exists()).toBe(false);
    expect(router.currentRoute.value.fullPath).toBe(`/articles/${page}`);
    expect(history.length).toBe(historyLength);
    // the router took no navigation from it
    expect(afterEach).not.toHaveBeenCalled();
    expect(router.listening).toBe(true);
    removeAfterEach();
    wrapper.unmount();
  });

  it('leaves its history entry when closed by Escape, and the page stays', async () => {
    const { wrapper } = await showViewer();
    expect(history.state.c2cImageViewer).toBe(true);
    const afterEach = vi.fn();
    const removeAfterEach = router.afterEach(afterEach);

    // a modal over it is closed first, and the sheet of a map under it stays
    const modalOpen = ref(true);
    const scope = effectScope();
    scope.run(() => useEscapeLayer(modalOpen, () => (modalOpen.value = false)));
    escape();
    await flushPromises();
    expect(modalOpen.value).toBe(false);
    expect(wrapper.find('.image-viewer').exists()).toBe(true);
    scope.stop();

    const back = popstate();
    escape();
    await back;
    await flushPromises();

    expect(wrapper.find('.image-viewer').exists()).toBe(false);
    expect(history.state.c2cImageViewer).toBeUndefined();
    expect(router.currentRoute.value.fullPath).toBe(`/articles/${page}`);
    expect(afterEach).not.toHaveBeenCalled();
    expect(router.listening).toBe(true);
    removeAfterEach();
    wrapper.unmount();
  });

  it('goes back to the page on forward to the entry of a closed viewer', async () => {
    const { wrapper } = await showViewer();
    const back = popstate();
    escape();
    await back;
    await flushPromises();

    // forward to the viewer's entry, then the router back to the page's one
    const forwardAndBack = popstate().then(popstate);
    history.forward();
    await forwardAndBack;
    await flushPromises();

    expect(history.state.c2cImageViewer).toBeUndefined();
    expect(router.currentRoute.value.fullPath).toBe(`/articles/${page}`);
    expect(wrapper.find('.image-viewer').exists()).toBe(false);
    wrapper.unmount();
  });

  it('closes on a link, whose page takes the place of its history entry', async () => {
    const { wrapper } = await showViewer();
    const historyLength = history.length;

    await router.push('/images/2');
    await flushPromises();

    expect(wrapper.find('.image-viewer').exists()).toBe(false);
    expect(router.currentRoute.value.fullPath).toBe('/images/2');
    expect(history.length).toBe(historyLength);
    expect(history.state.c2cImageViewer).toBeUndefined();
    expect(router.listening).toBe(true);
    wrapper.unmount();
  });

  it('hides and shows the buttons on tap, on mobile', async () => {
    const { wrapper, swiperElement } = await showViewer({ isMobile: true });

    // what Swiper emits on a tap (a click without a swipe)
    swiperElement.swiper.emit('click', { target: swiperElement });
    await flushPromises();
    expect(wrapper.find('.image-viewer').classes()).toContain('hide-buttons');

    swiperElement.swiper.emit('click', { target: swiperElement });
    await flushPromises();
    expect(wrapper.find('.image-viewer').classes()).not.toContain('hide-buttons');
    wrapper.unmount();
  });

  it('keeps the buttons on tap while the infos are shown, on mobile', async () => {
    const { wrapper, swiperElement } = await showViewer({ isMobile: true });

    await wrapper.find('fa-icon-stub[icon="info-circle"]').trigger('click');
    swiperElement.swiper.emit('click', { target: swiperElement });
    await flushPromises();
    expect(wrapper.find('.image-viewer').classes()).not.toContain('hide-buttons');

    // closed by their button, the tap hides the buttons again
    await wrapper.find('fa-icon-stub[icon="info-circle"]').trigger('click');
    swiperElement.swiper.emit('click', { target: swiperElement });
    await flushPromises();
    expect(wrapper.find('.image-viewer').classes()).toContain('hide-buttons');
    wrapper.unmount();
  });

  describe('fullscreen', () => {
    // jsdom has no Fullscreen API: the browser's side, which sets the element and tells it by fullscreenchange
    let fullscreenElement: Element | null = null;
    const setFullscreenElement = (element: Element | null) => {
      fullscreenElement = element;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
    const requestFullscreen = vi.fn(function (this: Element) {
      setFullscreenElement(this);
      return Promise.resolve();
    });
    const exitFullscreen = vi.fn(() => {
      setFullscreenElement(null);
      return Promise.resolve();
    });
    Element.prototype.requestFullscreen = requestFullscreen;
    document.exitFullscreen = exitFullscreen;

    afterEach(() => {
      fullscreenElement = null;
      requestFullscreen.mockClear();
      exitFullscreen.mockClear();
    });

    const fullscreenIcon = (wrapper: Awaited<ReturnType<typeof showViewer>>['wrapper']) =>
      wrapper.findAll('fa-icon-stub').find((icon) => ['expand', 'compress'].includes(icon.attributes('icon')!))!;

    it('has no fullscreen button where the browser has no full screen (iPhone)', async () => {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
      try {
        const { wrapper } = await showViewer();
        expect(fullscreenIcon(wrapper)).toBeUndefined();
        wrapper.unmount();
      } finally {
        delete (document as unknown as Record<string, unknown>).fullscreenEnabled;
      }
    });

    it('shows the exit icon in fullscreen, and the enter one once left by its icon', async () => {
      const { wrapper } = await showViewer();
      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('expand');

      await fullscreenIcon(wrapper).trigger('click');
      expect(requestFullscreen).toHaveBeenCalledTimes(1);
      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('compress');

      await fullscreenIcon(wrapper).trigger('click');
      expect(exitFullscreen).toHaveBeenCalledTimes(1);
      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('expand');
      wrapper.unmount();
    });

    it('shows the enter icon again when fullscreen is left by the browser (Escape, F11)', async () => {
      const { wrapper } = await showViewer();
      await fullscreenIcon(wrapper).trigger('click');
      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('compress');

      // Escape in fullscreen goes to the browser, the page gets no keydown
      setFullscreenElement(null);
      await flushPromises();

      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('expand');
      expect(wrapper.find('.image-viewer').exists()).toBe(true);
      wrapper.unmount();
    });

    it('keeps the enter icon when the request is refused', async () => {
      requestFullscreen.mockImplementationOnce(() => Promise.reject(new TypeError('refused')));
      const { wrapper } = await showViewer();

      await fullscreenIcon(wrapper).trigger('click');

      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('expand');
      wrapper.unmount();
    });

    it('leaves fullscreen when closed, and opens again with the enter icon', async () => {
      const { wrapper } = await showViewer();
      await fullscreenIcon(wrapper).trigger('click');

      history.back();
      await popstate();
      await flushPromises();

      expect(exitFullscreen).toHaveBeenCalledTimes(1);
      expect(wrapper.find('.image-viewer').exists()).toBe(false);

      (wrapper.vm as unknown as ImageViewerApi).show(image(1));
      await flushPromises();
      expect(fullscreenIcon(wrapper).attributes('icon')).toBe('expand');
      wrapper.unmount();
    });
  });

  it('offers the AVIF image of the recent images, and no WebP', async () => {
    config.urls.modernThumbnailsTimestamp = 1;
    try {
      const { wrapper } = await showViewer();
      const sources = wrapper.findAll('picture source');
      expect(sources.map((source) => source.attributes('type'))).toEqual(['image/avif', 'image/avif']);
      expect(sources[0].attributes('srcset')).toBe('https://media.example.org/1588000000_1BI.avif');
      wrapper.unmount();
    } finally {
      config.urls.modernThumbnailsTimestamp = 0;
    }
  });

  it('offers only the JPG image of a just uploaded image, whose AVIF one may not be built yet', async () => {
    config.urls.modernThumbnailsTimestamp = 1;
    try {
      const { wrapper } = await showViewer({ shown: { ...image(2), modernThumbnailsPending: true } });
      const pictures = wrapper.findAll('picture');
      expect(pictures[0].findAll('source')).toHaveLength(1);
      expect(pictures[1].findAll('source')).toHaveLength(0);
      expect(pictures[1].find('img').attributes('src')).toBe('https://media.example.org/1588000000_2BI.jpg');
      wrapper.unmount();
    } finally {
      config.urls.modernThumbnailsTimestamp = 0;
    }
  });

  it('offers the AVIF images of just uploaded images once they are published, when shown again', async () => {
    config.urls.modernThumbnailsTimestamp = 1;
    try {
      const uploaded = { ...image(2), modernThumbnailsPending: true };
      const { wrapper } = await showViewer({ shown: uploaded });
      expect(wrapper.findAll('picture')[1].findAll('source')).toHaveLength(0);

      // published: the flag of the image is cleared; it is another one that is shown
      uploaded.modernThumbnailsPending = false;
      (wrapper.vm as unknown as ImageViewerApi).show(image(1));
      await flushPromises();
      expect(wrapper.findAll('picture')[1].findAll('source')).toHaveLength(1);
      wrapper.unmount();
    } finally {
      config.urls.modernThumbnailsTimestamp = 0;
    }
  });

  it('shows the JPG image when the AVIF one fails', async () => {
    config.urls.modernThumbnailsTimestamp = 1;
    try {
      const { wrapper } = await showViewer();
      const picture = wrapper.findAll('picture')[1].element;
      // as the browser does: on the image, without bubbling
      picture.querySelector('img')!.dispatchEvent(new Event('error'));

      expect(picture.querySelector('source')!.srcset).toBe('https://media.example.org/1588000000_2BI.jpg');
      wrapper.unmount();
    } finally {
      config.urls.modernThumbnailsTimestamp = 0;
    }
  });

  it('shows the MI image when the BI ones fail, as offline where only the MI ones are saved', async () => {
    config.urls.modernThumbnailsTimestamp = 1;
    try {
      const { wrapper } = await showViewer();
      const picture = wrapper.findAll('picture')[1].element;
      const img = picture.querySelector('img')!;
      const source = picture.querySelector('source')!;
      const fail = () => img.dispatchEvent(new Event('error'));

      fail(); // BI AVIF
      fail(); // BI JPG
      expect(source.srcset).toBe('https://media.example.org/1588000000_2MI.avif');
      expect(img.getAttribute('src')).toBe('https://media.example.org/1588000000_2MI.jpg');
      fail(); // MI AVIF
      expect(source.srcset).toBe('https://media.example.org/1588000000_2MI.jpg');
      fail(); // MI JPG: nothing more to try
      expect(source.srcset).toBe('https://media.example.org/1588000000_2MI.jpg');
      expect(img.getAttribute('src')).toBe('https://media.example.org/1588000000_2MI.jpg');
      wrapper.unmount();
    } finally {
      config.urls.modernThumbnailsTimestamp = 0;
    }
  });

  it('shows the MI JPG image of an image without AVIF ones when the BI one fails', async () => {
    const { wrapper } = await showViewer();
    const img = wrapper.findAll('picture')[1].element.querySelector('img')!;
    img.dispatchEvent(new Event('error'));
    expect(img.getAttribute('src')).toBe('https://media.example.org/1588000000_2MI.jpg');
    wrapper.unmount();
  });

  describe('HD', () => {
    const MEDIA = 'https://media.example.org';
    const original = (id: number) => `${MEDIA}/1588000000_${id}.jpg`;
    const big = (id: number) => `${MEDIA}/1588000000_${id}BI.jpg`;

    type Wrapper = Awaited<ReturnType<typeof showViewer>>['wrapper'];

    const resize = async (width: number, height: number, ratio = 1) => {
      vi.stubGlobal('innerWidth', width);
      vi.stubGlobal('innerHeight', height);
      vi.stubGlobal('devicePixelRatio', ratio);
      window.dispatchEvent(new Event('resize'));
      await flushPromises();
    };

    // the originals are loaded aside, which jsdom doesn't do: they load at once, but the ones failing or held back
    const failing = new Set<string>();
    const held = new Map<string, () => void>();
    let holding = false;
    const requested: string[] = [];
    class LoadedImage {
      onload = () => {};
      onerror = () => {};
      set src(url: string) {
        requested.push(url);
        const done = () => (failing.has(url) ? this.onerror() : this.onload());
        if (holding) {
          held.set(url, done);
        } else {
          queueMicrotask(done);
        }
      }
    }

    beforeEach(async () => {
      failing.clear();
      held.clear();
      holding = false;
      requested.length = 0;
      vi.stubGlobal('Image', LoadedImage);
      await resize(2560, 1440);
    });
    afterEach(() => vi.unstubAllGlobals());

    const button = (wrapper: Wrapper) => wrapper.find('.image-viewer-hd');
    const img = (wrapper: Wrapper, id: number) => wrapper.find<HTMLImageElement>(`img[alt="image ${id}"]`);
    const src = (wrapper: Wrapper, id: number) => img(wrapper, id).attributes('src');
    const toggle = async (wrapper: Wrapper) => {
      await button(wrapper).trigger('click');
      await flushPromises();
    };
    const fail = async (wrapper: Wrapper, id: number) => {
      img(wrapper, id).element.dispatchEvent(new Event('error'));
      await flushPromises();
    };
    const close = async () => {
      const back = popstate();
      escape();
      await back;
      await flushPromises();
    };
    const show = async (wrapper: Wrapper, id: number) => {
      (wrapper.vm as unknown as ImageViewerApi).show(image(id));
      await flushPromises();
    };

    it('leaves the BI image and its AVIF one untouched until the original is loaded', async () => {
      holding = true;
      config.urls.modernThumbnailsTimestamp = 1;
      const { wrapper } = await showViewer({ shown: { ...image(2), filename: '1700000000_2.jpg' } });
      const shown = () => img(wrapper, 2).element.parentElement!.innerHTML;
      const before = shown();
      expect(before).toContain('1700000000_2BI.avif');

      await toggle(wrapper);

      expect(requested).toEqual([`${MEDIA}/1700000000_2.jpg`]);
      expect(shown()).toBe(before);

      held.get(`${MEDIA}/1700000000_2.jpg`)!();
      await flushPromises();

      expect(src(wrapper, 2)).toBe(`${MEDIA}/1700000000_2.jpg`);
      expect(img(wrapper, 2).element.parentElement!.querySelector('source')).toBeNull();
      wrapper.unmount();
      config.urls.modernThumbnailsTimestamp = 0;
    });

    it('stays on the BI image of an original that cannot be loaded, until switched off and on', async () => {
      failing.add(original(2));
      const { wrapper } = await showViewer();

      await toggle(wrapper);

      expect(src(wrapper, 2)).toBe(big(2));

      failing.clear();
      await toggle(wrapper);
      await toggle(wrapper);

      expect(src(wrapper, 2)).toBe(original(2));
      wrapper.unmount();
    });

    it.each([
      [1920, 1080, 1, true],
      [2560, 1440, 1, true],
      // iPad, both ways
      [1180, 820, 2, true],
      [820, 1180, 2, true],
      [1024, 500, 2, true],
      // not more pixels than the BI image
      [1366, 768, 1, false],
      [1900, 1000, 1, false],
      // a window too small: phones, both ways, however dense
      [390, 844, 3, false],
      [844, 390, 3, false],
      [1023, 600, 2, false],
      [1024, 499, 2, false],
    ])('is offered in a window of %i x %i at a ratio of %f: %s', async (width, height, ratio, offered) => {
      await resize(width, height, ratio);

      const { wrapper } = await showViewer();

      expect(button(wrapper).exists()).toBe(offered);
      wrapper.unmount();
    });

    it.each([
      ['a wide original', { width: 1901, height: 1000 }, true],
      ['a tall original', { width: 1000, height: 3000 }, true],
      ['an SVG', { width: 100, height: 100, filename: '1588000000_2.SVG' }, true],
      ['an original of an unknown size', { width: null, height: null }, true],
      ['an original no larger than the screen needs', { width: 1900, height: 1200 }, false],
      ['a small original', { width: 800, height: 600 }, false],
    ])('is offered for %s: %s', async (_name, size, offered) => {
      const { wrapper } = await showViewer({ shown: { ...image(2), ...size } });

      expect(button(wrapper).exists()).toBe(offered);
      wrapper.unmount();
    });

    it('is off by default, and shows the original instead of the BI images once on', async () => {
      config.urls.modernThumbnailsTimestamp = 1;
      try {
        const { wrapper } = await showViewer();
        const sources = () => img(wrapper, 2).element.parentElement!.querySelectorAll('source');
        expect(button(wrapper).attributes('aria-pressed')).toBe('false');
        // named by its text, "HD", that the title only explains
        expect(button(wrapper).text()).toBe('HD');
        expect(button(wrapper).attributes('aria-label')).toBeUndefined();
        expect(button(wrapper).attributes('title')).toBe('High definition');
        expect(src(wrapper, 2)).toBe(big(2));

        await toggle(wrapper);

        expect(button(wrapper).attributes('aria-pressed')).toBe('true');
        expect(src(wrapper, 2)).toBe(original(2));
        // no AVIF BI image taking its place
        expect(sources()).toHaveLength(0);

        await toggle(wrapper);

        expect(button(wrapper).attributes('aria-pressed')).toBe('false');
        expect(src(wrapper, 2)).toBe(big(2));
        expect(sources()[0].getAttribute('srcset')).toBe(`${MEDIA}/1588000000_2BI.avif`);
        wrapper.unmount();
      } finally {
        config.urls.modernThumbnailsTimestamp = 0;
      }
    });

    it('fills the slide with an SVG original, which may have no size of its own', async () => {
      const { wrapper } = await showViewer({ shown: { ...image(2), filename: '1588000000_2.svg' } });
      const picture = () => img(wrapper, 2).element.parentElement!;
      expect(picture().className).toBe('');

      await toggle(wrapper);

      expect(src(wrapper, 2)).toBe(`${MEDIA}/1588000000_2.svg`);
      expect(picture().className).toBe('image-viewer-vector');
      wrapper.unmount();
    });

    it.each([
      ['an unknown size', {}],
      ['a known size', { width: 3000, height: 2000 }],
    ])('takes the original of an embedded image of %s from the API proxy', async (_name, size) => {
      // its file name is the one of its thumbnail: .jpg for an SVG or AVIF original too, whatever its size
      const { wrapper } = await showViewer({ shown: { ...image(2), ...size, filenameFromThumbnail: true } });

      await toggle(wrapper);

      expect(src(wrapper, 2)).toBe('https://api.example.org/images/proxy/2');
      expect(img(wrapper, 2).element.parentElement!.className).toBe('image-viewer-vector');
      await fail(wrapper, 2);
      expect(src(wrapper, 2)).toBe(big(2));
      wrapper.unmount();
    });

    it('stays on the BI image of an image not worth the original, without a button', async () => {
      const { wrapper, swiperElement } = await showViewer();
      (wrapper.vm as unknown as ImageViewerApi).push({ ...image(3), width: 800, height: 600 });
      await flushPromises();
      await toggle(wrapper);

      swiperElement.swiper.slideTo(2, 0);
      await flushPromises();

      expect(wrapper.find('.image-viewer-title').text()).toBe('image 3');
      expect(src(wrapper, 3)).toBe(big(3));
      expect(button(wrapper).exists()).toBe(false);
      wrapper.unmount();
    });

    it('shows the original of the images looked at only, which keep it until it is switched off', async () => {
      const { wrapper, swiperElement } = await showViewer();
      (wrapper.vm as unknown as ImageViewerApi).push(image(3));
      await flushPromises();

      await toggle(wrapper);

      // not the neighbours in advance
      expect([src(wrapper, 1), src(wrapper, 2), src(wrapper, 3)]).toEqual([big(1), original(2), big(3)]);

      swiperElement.swiper.slideTo(0, 0);
      await flushPromises();

      expect([src(wrapper, 1), src(wrapper, 2)]).toEqual([original(1), original(2)]);

      await toggle(wrapper);

      expect([src(wrapper, 1), src(wrapper, 2)]).toEqual([big(1), big(2)]);

      // on again: the image shown, not the ones looked at before
      await toggle(wrapper);

      expect([src(wrapper, 1), src(wrapper, 2)]).toEqual([original(1), big(2)]);
      wrapper.unmount();
    });

    it('goes back to the BI image when the original fails, and tries it again once switched on again', async () => {
      const { wrapper } = await showViewer();
      await toggle(wrapper);

      await fail(wrapper, 2);

      expect(src(wrapper, 2)).toBe(big(2));
      // the fallbacks of the BI image still apply
      await fail(wrapper, 2);
      expect(src(wrapper, 2)).toBe(`${MEDIA}/1588000000_2MI.jpg`);

      await toggle(wrapper);
      await toggle(wrapper);

      expect(src(wrapper, 2)).toBe(original(2));
      wrapper.unmount();
    });

    it('goes back to the AVIF BI image when the original fails', async () => {
      config.urls.modernThumbnailsTimestamp = 1;
      try {
        const { wrapper } = await showViewer();
        await toggle(wrapper);

        await fail(wrapper, 2);

        const source = img(wrapper, 2).element.parentElement!.querySelector('source')!;
        expect(source.getAttribute('srcset')).toBe(`${MEDIA}/1588000000_2BI.avif`);
        expect(src(wrapper, 2)).toBe(big(2));
        wrapper.unmount();
      } finally {
        config.urls.modernThumbnailsTimestamp = 0;
      }
    });

    it('shows the BI images in a window made too small, and the originals again once large enough', async () => {
      const { wrapper } = await showViewer();
      await toggle(wrapper);

      await resize(1280, 720);

      expect(button(wrapper).exists()).toBe(false);
      expect(src(wrapper, 2)).toBe(big(2));

      await resize(2560, 1440);

      expect(button(wrapper).attributes('aria-pressed')).toBe('true');
      expect(src(wrapper, 2)).toBe(original(2));
      wrapper.unmount();
    });

    it('stays on when the viewer is closed and opened again', async () => {
      const { wrapper } = await showViewer();
      await toggle(wrapper);

      await close();
      await show(wrapper, 1);

      expect(button(wrapper).attributes('aria-pressed')).toBe('true');
      expect(src(wrapper, 1)).toBe(original(1));
      wrapper.unmount();
    });

    it.each([
      ['query', { query: { lang: 'en' } }, 'true'],
      ['hash', { hash: '#comments' }, 'true'],
      ['path', { path: '/articles/another' }, 'false'],
    ])('on a change of the %s of the page: pressed %s', async (_name, to, pressed) => {
      const { wrapper } = await showViewer();
      await toggle(wrapper);
      await close();

      await router.push({ path: router.currentRoute.value.path, ...to });
      await flushPromises();
      await show(wrapper, 2);

      expect(button(wrapper).attributes('aria-pressed')).toBe(pressed);
      expect(src(wrapper, 2)).toBe(pressed === 'true' ? original(2) : big(2));
      wrapper.unmount();
    });

    it('is switched off by a link of the viewer to another page', async () => {
      const { wrapper } = await showViewer();
      await toggle(wrapper);

      await router.push('/images/2');
      await flushPromises();
      await show(wrapper, 2);

      expect(button(wrapper).attributes('aria-pressed')).toBe('false');
      wrapper.unmount();
    });

    it('works without a router', async () => {
      const { wrapper } = await showViewer({ routed: false });

      await toggle(wrapper);

      expect(src(wrapper, 2)).toBe(original(2));
      wrapper.unmount();
    });
  });

  describe('title', () => {
    const user: User = { isLogged: true, isModerator: false, id: 7 };

    it('is not offered to change when logged out', async () => {
      imageTitle.loadEditableImage.mockClear();
      const { wrapper } = await showViewer();
      expect(wrapper.find('.image-viewer-edit-title').exists()).toBe(false);
      expect(imageTitle.loadEditableImage).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it('is not offered to change when the user may not edit the image', async () => {
      imageTitle.loadEditableImage.mockResolvedValue({ image: {}, editable: false });
      const { wrapper } = await showViewer({ user, shown: image(30) });
      await flushPromises();
      expect(wrapper.find('.image-viewer-edit-title').exists()).toBe(false);
      wrapper.unmount();
    });

    it('is changed in the viewer, and in the page', async () => {
      const loaded = { document_id: 31, locales: [{ lang: 'fr', title: 'image 31' }] };
      imageTitle.loadEditableImage.mockResolvedValue({ image: loaded, editable: true });
      imageTitle.saveImageTitle.mockResolvedValue(undefined);
      const shown = image(31);
      const { wrapper } = await showViewer({ user, shown });
      await flushPromises();
      expect(imageTitle.loadEditableImage).toHaveBeenCalledWith(31, 'fr', user, { creatorOnly: true });

      await wrapper.find('.image-viewer-edit-title').trigger('click');
      const input = wrapper.find<HTMLInputElement>('.image-viewer-title-form input');
      expect(input.element.value).toBe('image 31');
      await input.setValue('  Sunrise on the ridge ');
      await wrapper.find('.image-viewer-title-form').trigger('submit');
      await flushPromises();

      expect(imageTitle.saveImageTitle).toHaveBeenCalledWith(loaded, 'Sunrise on the ridge', expect.any(String));
      expect(wrapper.find('.image-viewer-title-form').exists()).toBe(false);
      expect(wrapper.find('.image-viewer-title').text()).toContain('Sunrise on the ridge');
      // the locale of the page's image
      expect(shown.locales[0].title).toBe('Sunrise on the ridge');
      wrapper.unmount();
    });

    it('offers to add a title to an untitled image, with words by the icon', async () => {
      const shown = { ...image(36), locales: [{ title: null }], image_type: 'collaborative' } as ViewerImage;
      const { wrapper } = await showViewer({ user, shown });
      await flushPromises();
      const button = wrapper.find('.image-viewer-edit-title');
      expect(button.attributes('aria-label')).toBe('Add a title');
      expect(button.find('.image-viewer-add-title').text()).toBe('Add a title');
      wrapper.unmount();
    });

    it('marks the title of an untitled image, hidden with the buttons, and not the one being added', async () => {
      const shown = { ...image(38), locales: [{ title: null }], image_type: 'collaborative' } as ViewerImage;
      const { wrapper } = await showViewer({ user, shown });
      await flushPromises();
      expect(wrapper.find('.image-viewer-title').classes()).toContain('is-untitled');
      await wrapper.find('.image-viewer-edit-title').trigger('click');
      expect(wrapper.find('.image-viewer-title').classes()).not.toContain('is-untitled');
      wrapper.unmount();
    });

    it('does not mark a title as untitled', async () => {
      const { wrapper } = await showViewer({
        user,
        shown: { ...image(39), image_type: 'collaborative' } as ViewerImage,
      });
      await flushPromises();
      expect(wrapper.find('.image-viewer-title').classes()).not.toContain('is-untitled');
      wrapper.unmount();
    });

    it('shows only the icon by a title', async () => {
      const { wrapper } = await showViewer({
        user,
        shown: { ...image(37), image_type: 'collaborative' } as ViewerImage,
      });
      await flushPromises();
      const button = wrapper.find('.image-viewer-edit-title');
      expect(button.attributes('aria-label')).toBe('Change the title');
      expect(button.find('.image-viewer-add-title').exists()).toBe(false);
      wrapper.unmount();
    });

    it('is offered on a collaborative image to its uploader only, not to the other users', async () => {
      for (const [id, editable] of [
        [40, true],
        [41, false],
      ] as const) {
        imageTitle.loadEditableImage.mockReset();
        imageTitle.loadEditableImage.mockResolvedValue({ image: {}, editable });
        const { wrapper } = await showViewer({
          user,
          shown: { ...image(id), image_type: 'collaborative' } as ViewerImage,
        });
        await flushPromises();
        // its uploader is in the image only
        expect(imageTitle.loadEditableImage).toHaveBeenCalledWith(id, 'fr', user, { creatorOnly: true });
        expect(wrapper.find('.image-viewer-edit-title').exists()).toBe(editable);
        // the edit form stays offered
        expect(wrapper.findComponent({ name: 'EditLink' }).exists()).toBe(true);
        wrapper.unmount();
      }
    });

    it('is offered on a collaborative image to a moderator without loading it first', async () => {
      imageTitle.loadEditableImage.mockReset();
      imageTitle.loadEditableImage.mockResolvedValue({ image: {}, editable: true });
      const moderator: User = { ...user, isModerator: true };
      const { wrapper } = await showViewer({
        user: moderator,
        shown: { ...image(33), image_type: 'collaborative' } as ViewerImage,
      });
      await flushPromises();

      expect(wrapper.find('.image-viewer-edit-title').exists()).toBe(true);
      expect(imageTitle.loadEditableImage).not.toHaveBeenCalled();

      await wrapper.find('.image-viewer-edit-title').trigger('click');
      expect(imageTitle.loadEditableImage).toHaveBeenCalledWith(33, 'fr', moderator, { creatorOnly: true });
      wrapper.unmount();
    });

    it('asks again the next time when the image could not be loaded', async () => {
      imageTitle.loadEditableImage.mockReset();
      imageTitle.loadEditableImage.mockRejectedValueOnce(new Error('network'));
      imageTitle.loadEditableImage.mockResolvedValue({ image: {}, editable: true });
      const { wrapper, swiperElement } = await showViewer({ user, shown: image(34) });
      await flushPromises();
      expect(wrapper.find('.image-viewer-edit-title').exists()).toBe(false);

      swiperElement.swiper.slideTo(0, 0);
      await flushPromises();
      swiperElement.swiper.slideTo(1, 0);
      await flushPromises();

      expect(imageTitle.loadEditableImage).toHaveBeenCalledWith(34, 'fr', user, { creatorOnly: true });
      expect(wrapper.find('.image-viewer-edit-title').exists()).toBe(true);
      wrapper.unmount();
    });

    it('loads the image again for a second change (its new versions)', async () => {
      imageTitle.loadEditableImage.mockReset();
      imageTitle.loadEditableImage.mockImplementation(async () => ({ image: {}, editable: true }));
      imageTitle.saveImageTitle.mockResolvedValue(undefined);
      const { wrapper } = await showViewer({ user, shown: image(35) });
      await flushPromises();

      for (const title of ['first', 'second']) {
        await wrapper.find('.image-viewer-edit-title').trigger('click');
        await wrapper.find('.image-viewer-title-form input').setValue(title);
        await wrapper.find('.image-viewer-title-form').trigger('submit');
        await flushPromises();
      }

      const loads = imageTitle.loadEditableImage.mock.calls.filter(([id]) => id === 35);
      expect(loads).toHaveLength(2);
      wrapper.unmount();
    });

    it('keeps the arrows and Escape in the field', async () => {
      imageTitle.loadEditableImage.mockResolvedValue({ image: {}, editable: true });
      const { wrapper } = await showViewer({ user, shown: image(32) });
      await flushPromises();
      await wrapper.find('.image-viewer-edit-title').trigger('click');

      await wrapper.find('.image-viewer-title-form input').trigger('keydown', { key: 'Escape' });

      // the edition is cancelled, the viewer stays
      expect(wrapper.find('.image-viewer-title-form').exists()).toBe(false);
      expect(wrapper.find('.image-viewer').exists()).toBe(true);
      wrapper.unmount();
    });
  });

  it('is closed by Escape before what was open under it', async () => {
    const closeSheet = vi.fn();
    const scope = effectScope();
    scope.run(() => useEscapeLayer(true, closeSheet));
    const { wrapper } = await showViewer();
    const back = popstate();
    escape();
    await back;
    await flushPromises();
    expect(wrapper.find('.image-viewer').exists()).toBe(false);
    expect(closeSheet).not.toHaveBeenCalled();
    scope.stop();
    wrapper.unmount();
  });
});
