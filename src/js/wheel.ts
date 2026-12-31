// a wheel counts in pixels, in lines or in pages (Firefox): about the pixels of each
const PIXELS_PER_UNIT = [1, 16, 800];

// The horizontal and vertical movement of a wheel event, in pixels
export function wheelPixels(event: WheelEvent) {
  const unit = PIXELS_PER_UNIT[event.deltaMode] ?? 1;
  // shift + wheel scrolls sideways: some browsers give it as a vertical movement
  const sideways = event.shiftKey && !event.deltaX;
  return {
    x: (sideways ? event.deltaY : event.deltaX) * unit,
    y: (sideways ? 0 : event.deltaY) * unit,
  };
}
