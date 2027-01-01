// The wheel (and the trackpad) in the image viewer: it moves a zoomed image that is clipped, else it shows the next or
// the previous image. A control-wheel (macOS trackpad pinch) zooms.
import type Swiper from 'swiper';

import { wheelPixels } from '@/js/wheel';

const MAX_ZOOM = 3;
// a longer pause between two wheel events starts a new gesture: a trackpad goes on sending them after the fingers left
// it (inertia), which would turn many images
const GESTURE_PAUSE = 200;
// the next swipe often comes before the end of the inertia: a push is a speed that rises again, this much at least
const MIN_PUSH = 10;
// a notch of a mouse wheel: a large movement, the same as the previous one, and not as close to it as the events of a
// trackpad are (16 ms)
const MIN_NOTCH = 40;
const NOTCH_PAUSE = 40;
// a gesture shorter than this is a shaky finger
const MIN_SCROLL = 20;
// the shortest time between two turns the same way: a quick flick, whose uneven speed can look like several swipes,
// doesn't run through the images
const TURN_PAUSE = 400;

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
  // the speed of the events: the previous one, the highest and the lowest after it of the gesture, and how many in a row
  // went up
  let last = 0;
  let peak = 0;
  let low = 0;
  let rises = 0;
  let lastTurn = -Infinity;
  let lastWay = 0;

  // whether this event starts another gesture, within the events of the one that turned the image
  const startsAgain = (size: number, pause: number) => {
    // once it slowed to half its speed, a rise is no more the fingers speeding up
    if (low > peak / 2) {
      peak = Math.max(peak, size);
      low = size === peak ? size : Math.min(low, size);
      return size >= MIN_NOTCH && size === last && pause >= NOTCH_PAUSE;
    }
    // twice in a row: a single jump is a frame that adds up two events
    rises = size > last ? rises + 1 : 0;
    low = Math.min(low, size);
    const pushed = rises >= 2 && size >= 2 * low && size - low >= MIN_PUSH;
    return pushed || (size >= MIN_NOTCH && size === last && pause >= NOTCH_PAUSE);
  };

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
      const pause = now - lastEvent;
      const size = Math.max(Math.abs(x), Math.abs(y));
      if (pause > GESTURE_PAUSE || (used?.axis && startsAgain(size, pause))) {
        restart();
      }
      lastEvent = now;
      last = size;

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
      peak = low = size;
      rises = 0;
      // too soon: the gesture is used all the same, or the rest of it would turn the image later. Going back is not
      // limited: the momentum never does
      if (way === lastWay && now - lastTurn < TURN_PAUSE) {
        return 0;
      }
      lastTurn = now;
      lastWay = way;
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
