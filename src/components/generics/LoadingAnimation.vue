<template>
  <!-- the one loading indicator of the site: the strokes of the logo light up in turn. Not for a button the user just
       pressed (.button.is-loading), nor for a list of cards (SkeletonCard) -->
  <div class="loading-animation" :class="{ 'is-small': small }" role="status">
    <svg viewBox="0 0 524 176" aria-hidden="true">
      <!-- the paths of logo_small.svg, with its transforms merged -->
      <g transform="matrix(1.58648 0 0 -1.5793 -242.111 705.147)">
        <path
          d="m 223.68,425.24 c -13.3,-25.7 -62.98,-56.31 -65.66,-56.9 l -2.27,-1.44 c -0.95,-1.38 -1.16,-3.41 -1.19,-4.59 l -1.67,-3.49 c -0.19,-0.36 -0.28,-0.78 -0.29,-1.21 -0.01,-0.21 0.01,-0.43 0.05,-0.64 0.11,-0.62 0.42,-1.16 0.85,-1.5 7.72,-5.96 55.62,20.18 71.5,50.86 0.28,0.55 0.38,1.21 0.28,1.84 -0.1,0.64 6.23,13.63 5.8,13.98 0,0 -3.11,2.58 -3.19,2.64 l -1.65,1.24 c -0.88,0.65 -2.01,0.31 -2.57,-0.79"
        />
        <path
          d="m 246.44,445.01 0.37,-4.62 c 0.21,-0.02 21.32,-2.5 32.45,-29.65 15.08,-36.77 48.78,-56.59 128.83,-75.69 l 1.09,4.74 c -0.1,0.03 -9.82,3.08 -46.59,21.75 -7.97,4.05 -24.78,16.75 -31.64,22.02 -9.48,7.27 -17.41,16.98 -25.09,26.37 -5.59,6.85 -10.87,13.32 -16.36,18.31 -27.6,25.11 -42.44,17.13 -43.06,16.78"
        />
        <path
          class="dark"
          d="m 379.51,396.81 c 4.81,-2.99 9.65,-7.03 14.78,-11.31 7.04,-5.86 14.29,-11.91 22.52,-16.17 5.95,-3.08 20.5,-10.48 27.19,-12.63 30.87,-9.9 38.83,-11.22 38.91,-11.23 l -0.36,-3.36 c -64.93,6.68 -93.52,17.62 -109.24,41.78 -11.62,17.84 -28.49,17.84 -28.66,17.83 l -0.78,3.16 c 0.46,0.29 11.28,7.01 35.64,-8.09"
        />
        <path
          class="dark"
          d="m 337.03,395.21 1.31,-0.88 c 0.06,-0.05 2.52,-1.88 2.52,-1.88 0.34,-0.25 0.56,-0.64 0.65,-1.08 0.07,-0.43 -0.01,-0.9 -0.23,-1.28 -12.66,-21.11 -50.69,-38.67 -56.8,-34.42 -0.34,0.24 -0.6,0.62 -0.68,1.06 -0.03,0.14 -0.04,0.29 -0.03,0.44 0.01,0.3 0.08,0.58 0.23,0.84 l 1.33,2.4 c 0.03,0.82 0.2,2.23 0.94,3.18 l 1.8,0.97 c 2.13,0.38 36.3,12.44 46.9,30.14 0.46,0.75 1.35,0.98 2.05,0.51"
        />
      </g>
    </svg>
    <span :class="{ 'is-default-label': !label }">{{ label || $gettext('Loading...') }}</span>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'LoadingAnimation' });

defineProps({
  // for a panel, or under a list: without the text, unless it is a label of its own
  small: {
    type: Boolean,
    default: false,
  },
  // what is loading, instead of "Loading..."
  label: {
    type: String,
    default: undefined,
  },
});
</script>

<style scoped>
.loading-animation {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 1.5rem 0;
  color: var(--app-text-muted);
  /* nothing for a fast answer: a flash is worse than a short wait */
  animation: loading-appear 0.2s 0.3s both;

  svg {
    width: 120px;
    max-width: 100%;
  }

  path {
    /* the orange of the logo */
    fill: #f68712;
    animation: loading-stroke 1.8s ease-in-out infinite both;

    &:nth-of-type(2) {
      animation-delay: 0.2s;
    }

    &:nth-of-type(3) {
      animation-delay: 0.4s;
    }

    &:nth-of-type(4) {
      animation-delay: 0.6s;
    }
  }

  .dark {
    fill: var(--c2c-grey-darker);
  }

  &.is-small {
    padding: 0.5rem 0;
    font-size: var(--c2c-size-7);

    svg {
      width: 60px;
    }
  }
}

/* the small one moves: enough to tell it is loading. Read by the screen readers all the same; printed with its text */
@media screen and (prefers-reduced-motion: no-preference) {
  .is-small .is-default-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}

/* the logo stands still, in full color: the text tells it is loading, even on the small one */
@media (prefers-reduced-motion: reduce) {
  .loading-animation path {
    animation: none;
  }
}

@keyframes loading-appear {
  from {
    opacity: 0;
  }
}

@keyframes loading-stroke {
  0%,
  70%,
  100% {
    opacity: 0.18;
  }

  30% {
    opacity: 1;
  }
}
</style>
