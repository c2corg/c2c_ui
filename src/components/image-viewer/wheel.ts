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

// The gestures of the wheel: says which way to turn the image (1 the next one, -1 the previous one, 0 not now)
function createGestures() {
  let lastEvent = -Infinity;
  let sumX = 0;
  let sumY = 0;
  // set once the gesture has been used: the axis and the way it turned the image, none when it moved it
  let used: { axis?: 'x' | 'y'; way?: number } | null = null;
  let backwards = 0;

  const restart = () => {
    sumX = sumY = backwards = 0;
    used = null;
  };

  return {
    // the rest of a gesture that moved the image doesn't turn it
    use() {
      lastEvent = performance.now();
      used = {};
    },
    turn(x: number, y: number, canTurn: boolean) {
      const now = performance.now();
      if (now - lastEvent > GESTURE_PAUSE) {
        restart();
      }
      lastEvent = now;

      // a scroll back is a new gesture, when it is more than the jitter of a finger. On the axis that turned the
      // image: a diagonal scroll, whose other axis goes the other way, doesn't turn it back
      if (used?.axis) {
        const delta = used.axis === 'x' ? x : y;
        backwards = delta * used.way! < 0 ? backwards + Math.abs(delta) : 0;
        if (backwards < MIN_SCROLL) {
          return 0;
        }
        // the new gesture starts with all of the way back, not its last event only
        const { axis } = used;
        const back = -used.way! * backwards;
        restart();
        x = axis === 'x' ? back : 0;
        y = axis === 'y' ? back : 0;
      }

      sumX += x;
      sumY += y;
      const axis = Math.abs(sumX) > Math.abs(sumY) ? 'x' : 'y';
      const sum = axis === 'x' ? sumX : sumY;
      if (used || !canTurn || Math.abs(sum) < MIN_SCROLL) {
        return 0;
      }
      const way = Math.sign(sum);
      used = { axis, way };
      return way;
    },
  };
}

export function createViewerWheel() {
  const gestures = createGestures();

  // canTurn: not while the title is being typed, which another image would discard
  return function onWheel(event: WheelEvent, swiper: Swiper | undefined, canTurn: boolean) {
    // the page behind the viewer neither scrolls nor zooms, and a horizontal swipe doesn't go back in the history
    event.preventDefault();
    if (!swiper) {
      return;
    }
    const { x, y } = wheelPixels(event);
    // while the slides move, the zoom is still the one of the image that leaves, and the active slide the next one
    if (event.ctrlKey) {
      if (!swiper.animating) {
        zoomBy(swiper, y);
      }
      return;
    }

    const image = !swiper.animating && swiper.zoom.scale > 1 ? zoomedImage(swiper) : null;
    if (image && (image.maxX > 0 || image.maxY > 0)) {
      image.wrapper.style.transitionDuration = '0ms';
      moveTo(image, image.x - x, image.y - y);
      gestures.use();
      return;
    }
    const way = gestures.turn(x, y, canTurn);
    if (way > 0) {
      swiper.slideNext();
    } else if (way < 0) {
      swiper.slidePrev();
    }
  };
}
