<template>
  <!-- the gestures that line up the view of the camera (CameraView.vue), each over what it does to the white line: from
       the dotted one to the plain one. No text: nothing to read, nothing to translate but its description. The touches
       go through it, to the view under it -->
  <div
    class="camera-help"
    role="img"
    :aria-label="$gettext('Drag to move the white line in any direction, pinch to widen or narrow it')"
  >
    <div class="camera-help-drawing">
      <svg viewBox="-128 -122 256 256" aria-hidden="true">
        <path
          class="camera-help-line camera-help-line--before"
          d="M-131-20-104-46-88-36-56-80-38-58-22-68 8-28 32-50 56-26 79-16"
        />
        <path class="camera-help-line" d="M-101-44-74-70-58-60-26-104-8-82 8-92 38-52 62-74 86-50 109-40" />
        <g transform="translate(-24 30) scale(0.8)">
          <path
            class="camera-help-arrow"
            d="M25 0H70M60 8.3 70 0 60-8.3M-25 0H-70M-60-8.3-70 0-60 8.3M0 25V70M-8.3 60 0 70 8.3 60M0-25V-70M8.3-60 0-70-8.3-60"
          />
          <g transform="rotate(-37) scale(0.86)">
            <path class="camera-help-hand" :d="DRAG_HAND" />
            <path class="camera-help-hand camera-help-hand--inside" :d="DRAG_HAND" />
            <path class="camera-help-fold" d="M10 84V100M29.5 88V103M48 94V107" />
          </g>
        </g>
      </svg>
    </div>
    <div class="camera-help-drawing">
      <svg viewBox="-128 -122 256 256" aria-hidden="true">
        <path
          class="camera-help-line camera-help-line--before"
          d="M-52-36-39-57-31-49-15-84-6-67 2-75 17-43 29-60 41-41 52-33"
        />
        <path class="camera-help-line" d="M-110-42-82-70-65-59-31-108-13-84 4-95 36-51 61-75 86-48 110-37" />
        <g transform="translate(-14 42) scale(0.7)">
          <path class="camera-help-hand" :d="PINCH_HAND" />
          <path class="camera-help-hand camera-help-hand--inside" :d="PINCH_HAND" />
          <path class="camera-help-fold" d="M73 22 75 42M92.5 30 93.5 48M109 45V58" />
          <path class="camera-help-arrow" d="M46-46 74-74M72.8-61 74-74 61-72.8M-46 46-74 74M-72.8 61-74 74-61 72.8" />
        </g>
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
// the hands: the fingers (lines as thick as them) then the palm, drawn twice, in white then thinner in grey, which
// leaves a white outline around them all. The tip of the finger that drags at 0,0; those that pinch around it
const DRAG_HAND = 'M0 8V92M20 76V92M39 80V96M57 87V102M-24 88-4 116M0 90 57 100 55 124 44 146H12L-2 118Z';
const PINCH_HAND =
  'M30-30 52-6 64 28M-30 30 2 40 40 68M82 12 84 36M101 24 102 46M117 40 116 58M64 28 116 56 112 88 98 116H66L40 70Z';
</script>

<style scoped>
/* one over the other, or side by side when the view is wider than high (a container query of the view: see
   CameraView.vue); clear of the buttons at the top, and of the small map and the strip of the directions */
.camera-help {
  --help-ink: white;
  --help-inside: #3c434a;

  position: absolute;
  inset: calc(env(safe-area-inset-top) + 60px) 0 calc(env(safe-area-inset-bottom) + 150px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;

  @container (orientation: landscape) {
    inset: calc(env(safe-area-inset-top) + 8px) 64px calc(env(safe-area-inset-bottom) + 48px);
    flex-direction: row;
  }
}

.camera-help-drawing {
  position: relative;
  flex: none;
  /* of the view (the container): the camera still seen around */
  width: min(230px, 30cqh);
  aspect-ratio: 1;

  @container (orientation: landscape) {
    width: min(230px, 58cqh, 38cqw);
  }

  /* what is behind, blurred and darkened, fading out: the white drawing seen over a bright sky and snow */
  &::before {
    content: '';
    position: absolute;
    inset: -6px;
    background: rgba(60, 67, 74, 0.78);
    backdrop-filter: blur(7px);
    mask-image: radial-gradient(closest-side, black 55%, rgba(0, 0, 0, 0.55) 78%, transparent);
  }

  svg {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    padding: 6%;
  }
}

.camera-help-line,
.camera-help-arrow,
.camera-help-fold {
  fill: none;
  stroke: var(--help-ink);
  stroke-linecap: round;
  stroke-linejoin: round;
}

.camera-help-line {
  stroke-width: 4.5;
}

.camera-help-line--before {
  stroke-width: 3;
  stroke-dasharray: 2 8;
}

.camera-help-arrow {
  stroke-width: 6;
}

.camera-help-fold {
  stroke-width: 3;
}

.camera-help-hand {
  fill: var(--help-ink);
  stroke: var(--help-ink);
  stroke-width: 24;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.camera-help-hand--inside {
  fill: var(--help-inside);
  stroke: var(--help-inside);
  stroke-width: 17;
}
</style>
