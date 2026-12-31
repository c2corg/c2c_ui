// The wheel (and the trackpad) in the image viewer: it moves a zoomed image that is clipped, else it shows the next or
// the previous image. A control-wheel (macOS trackpad pinch) zooms.
import type Swiper from 'swiper';

import { wheelPixels } from '@/js/wheel';

const MAX_ZOOM = 3;
// a longer pause between two wheel events starts a new gesture: a trackpad goes on sending them after the fingers left
// it (inertia), which would turn many images
const GESTURE_PAUSE = 200;
// a gesture shorter than this is a shaky finger
const MIN_SCROLL = 20;

// the parts of the active slide, and how far the image can be moved each way from its centre
function zoomedImage(swiper: Swiper) {
  const slide = swiper.slidesEl.querySelector<HTMLElement>('.swiper-slide-active');
  const wrapper = slide?.querySelector<HTMLElement>('.swiper-zoom-container');
  const image = wrapper?.querySelector('img');
  if (!slide || !wrapper || !image) {
    return null;
  }
  const { scale } = swiper.zoom;
  // where Swiper, or we, last put it: the style, not the computed one, which lags behind during a transition
  const [, x = '0', y = '0'] =
    /translate3d\(\s*(-?[\d.]+(?:e-?\d+)?)(?:px)?,\s*(-?[\d.]+(?:e-?\d+)?)/.exec(wrapper.style.transform) ?? [];
  return {
    wrapper,
    x: Number(x),
    y: Number(y),
    maxX: Math.max((image.offsetWidth * scale - slide.offsetWidth) / 2, 0),
    maxY: Math.max((image.offsetHeight * scale - slide.offsetHeight) / 2, 0),
  };
}

type ZoomedImage = NonNullable<ReturnType<typeof zoomedImage>>;

function moveTo({ wrapper, maxX, maxY }: ZoomedImage, x: number, y: number) {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, -max), max);
  wrapper.style.transform = `translate3d(${clamp(x, maxX)}px, ${clamp(y, maxY)}px, 0)`;
}

// the centre of the view stays where it is: Swiper's zoom.in() jumps to a corner when the image was not zoomed
function zoomBy(swiper: Swiper, deltaY: number) {
  const before = zoomedImage(swiper);
  const from = swiper.zoom.scale;
  const scale = Math.min(Math.max(from * Math.exp(-deltaY * 0.01), 1), MAX_ZOOM);
  if (scale <= 1) {
    swiper.zoom.out();
    return;
  }
  swiper.zoom.in(scale);
  const after = zoomedImage(swiper);
  if (before && after) {
    moveTo(after, (before.x * scale) / from, (before.y * scale) / from);
  }
}

export function createViewerWheel() {
  let lastEvent = -Infinity;
  let scrolled = 0;
  let turned = false;

  // canTurn: not while the title is being typed, which another image would discard
  return function onWheel(event: WheelEvent, swiper: Swiper | undefined, canTurn: boolean) {
    // the page behind the viewer neither scrolls nor zooms, and a horizontal swipe doesn't go back in the history
    event.preventDefault();
    if (!swiper) {
      return;
    }
    const { x, y } = wheelPixels(event);
    if (event.ctrlKey) {
      zoomBy(swiper, y);
      return;
    }

    const now = performance.now();
    const delta = Math.abs(x) > Math.abs(y) ? x : y;
    // a change of direction is a new gesture too
    if (now - lastEvent > GESTURE_PAUSE || delta * scrolled < 0) {
      scrolled = 0;
      turned = false;
    }
    lastEvent = now;
    scrolled += delta;

    const image = swiper.zoom.scale > 1 ? zoomedImage(swiper) : null;
    if (image && (image.maxX > 0 || image.maxY > 0)) {
      image.wrapper.style.transitionDuration = '0ms';
      moveTo(image, image.x - x, image.y - y);
      // the rest of a gesture that moved the image doesn't turn it
      turned = true;
    } else if (!turned && canTurn && Math.abs(scrolled) >= MIN_SCROLL) {
      turned = true;
      if (scrolled > 0) {
        swiper.slideNext();
      } else {
        swiper.slidePrev();
      }
    }
  };
}
