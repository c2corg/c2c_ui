<template>
  <div class="schuss fills-window">
    <canvas ref="canvas" class="schuss-canvas" :aria-label="$gettext('Ski slope')" />
    <div class="schuss-hud">
      <b>{{ score }}</b>
      <!-- drawn in CSS: the pixel font has no good pause or play glyph -->
      <button
        type="button"
        class="schuss-pause"
        :class="{ 'is-paused': screen === 'paused' }"
        :aria-label="screen === 'paused' ? $gettext('Resume') : $gettext('Pause')"
        @click="togglePause"
      />
    </div>
    <div
      v-for="popup of popups"
      :key="popup.id"
      class="schuss-popup"
      :class="{ 'is-warning': popup.warning }"
      :style="{ left: `${popup.x}px`, top: `${popup.y}px` }"
    >
      {{ popup.text }}
    </div>

    <div v-if="screen" class="schuss-overlay">
      <div class="schuss-card">
        <template v-if="screen === 'start'">
          <h1>SCHUSS</h1>
          <p>
            {{
              $gettext(
                'Ski down. Dodge trees, rocks and crevasses. Pass between the gates for a bonus. Beware of the yeti.'
              )
            }}
          </p>
          <div class="schuss-controls">
            <span>{{ $gettext('Hold your thumb left or right of the skier') }}</span>
            <span>{{ $gettext('Tap to jump over cliffs') }}</span>
          </div>
          <button type="button" class="schuss-button" @click="start">{{ $gettext('Start') }}</button>
          <p v-if="best" class="mt-3 mb-0">{{ $gettext('Best score:') }} {{ best }}</p>
        </template>
        <template v-else-if="screen === 'over'">
          <h2>{{ crashReason }}</h2>
          <div class="schuss-final">{{ score }}</div>
          <p v-if="newBest" class="schuss-new-best">{{ $gettext('New best score!') }}</p>
          <p v-else>{{ $gettext('Best score:') }} {{ best }}</p>
          <p class="schuss-tip">{{ tip }}</p>
          <button type="button" class="schuss-button" :disabled="!againReady" @click="start">
            {{ $gettext('Ski again') }}
          </button>
        </template>
        <template v-else>
          <h2>{{ $gettext('Paused') }}</h2>
          <button type="button" class="schuss-button" @click="resume">{{ $gettext('Resume') }}</button>
        </template>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';

import fontUrl from '@/assets/fonts/press-start-2p-latin.woff2?url';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { type CrashKind, createSchuss, type Schuss } from '@/js/schuss/game';

// Press Start 2P, Latin subset, SIL Open Font License (src/assets/fonts/press-start-2p-OFL.txt). Loaded once, also by
// keepSchussOffline (src/pwa/schuss-offline.ts) so that the service worker keeps it
let fontLoading: Promise<unknown> | undefined;

export function loadSchussFont(): Promise<unknown> {
  fontLoading ??= (async () => {
    const font = new FontFace('Press Start 2P', `url(${fontUrl})`);
    document.fonts.add(font);
    return font.load();
  })().catch(() => undefined);
  return fontLoading;
}

const BEST_SCORE_KEY = 'c2c.schussBest';

function loadBestScore(): number {
  try {
    return Number(localStorage.getItem(BEST_SCORE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number) {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // storage blocked: the best score is not kept
  }
}
</script>

<script setup lang="ts">
// A small ski game for the hut on a rainy day: the game itself is src/js/schuss/game.ts; here are its screens, texts
// and best score. Reached at /schuss, and on phones without a network from Favourites

defineOptions({ name: 'SchussView' });

const { $gettext } = useGlobalProperties();

const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const screen = ref<'start' | 'paused' | 'over' | null>('start');
const score = ref(0);
const best = ref(loadBestScore());
const newBest = ref(false);
const againReady = ref(false);
const crashKind = ref<CrashKind>('tree');
const tip = ref('');
const popups = ref<{ id: number; text: string; x: number; y: number; warning: boolean }[]>([]);
let popupId = 0;
let game: Schuss | undefined;

const crashReason = computed(
  () =>
    ({
      tree: $gettext('Hugged a tree'),
      rock: $gettext('Hit a rock'),
      crevasse: $gettext('Fell into a crevasse'),
      cliff: $gettext('Skied off a cliff'),
      gate: $gettext('You clipped a gate'),
      yeti: $gettext('The yeti got you'),
    })[crashKind.value]
);

const tips = () => [
  $gettext('Look outside: maybe the sun is back.'),
  $gettext('Check the clouds. Still grey? One more run.'),
  $gettext('Good time to wax your skis.'),
  $gettext('Ask the hut keeper about tomorrow’s forecast.'),
  $gettext('Read the route description again. Twice.'),
  $gettext('Have another tea. The mountain will wait.'),
  $gettext('Check your transceiver batteries.'),
  $gettext('Dry your skins by the stove.'),
  $gettext('Write yesterday’s outing report.'),
  $gettext('Is the cloud base lifting? Go and see.'),
  $gettext('Repack your bag. Something is always missing.'),
  $gettext('Find that peak on the wall map.'),
  $gettext('Stretch your legs. Real ones.'),
];

function showPopup(text: string, x: number, y: number, warning = false) {
  const id = ++popupId;
  popups.value.push({ id, text, x, y, warning });
  setTimeout(() => (popups.value = popups.value.filter((popup) => popup.id !== id)), 900);
}

function start() {
  screen.value = null;
  score.value = 0;
  newBest.value = false;
  game?.start();
}

function pause() {
  if (game?.state === 'playing') {
    game.pause();
    screen.value = 'paused';
  }
}

function resume() {
  screen.value = null;
  game?.resume();
}

function togglePause() {
  if (game?.state === 'paused') {
    resume();
  } else {
    pause();
  }
}

const pauseWhenHidden = () => document.hidden && pause();

onMounted(() => {
  void loadSchussFont();
  game = createSchuss(canvas.value!, {
    score: (value) => (score.value = value),
    popup: (kind, x, y, points) => {
      if (kind === 'gate') {
        showPopup(`+${points}`, x, y);
      } else if (kind === 'missed') {
        showPopup($gettext('missed'), x, y);
      } else {
        showPopup($gettext('YETI!'), x, y, true);
      }
    },
    crash: (kind) => {
      crashKind.value = kind;
      navigator.vibrate?.(kind === 'yeti' ? [80, 60, 160] : 120);
    },
    gameOver: (final) => {
      newBest.value = final > best.value;
      if (newBest.value) {
        best.value = final;
        saveBestScore(final);
      }
      const all = tips();
      tip.value = all[Math.floor(Math.random() * all.length)];
      // a thumb still on the screen does not start again at once
      againReady.value = false;
      setTimeout(() => (againReady.value = true), 600);
      screen.value = 'over';
    },
  });
  document.addEventListener('visibilitychange', pauseWhenHidden);
  addEventListener('blur', pause);
});

onBeforeUnmount(() => {
  game?.destroy();
  document.removeEventListener('visibilitychange', pauseWhenHidden);
  removeEventListener('blur', pause);
});
</script>

<style scoped>
/* the game takes the page under the navigation (.fills-window, App.vue), on snow, in a pixel font */
.schuss {
  position: relative;
  overflow: hidden;
  min-height: 300px;
  background: #f3f7fb;
  font:
    11px/1.7 'Press Start 2P',
    ui-monospace,
    monospace;
  color: #fff;
  user-select: none;
  touch-action: none;
  -webkit-touch-callout: none;
}

.schuss-canvas {
  position: absolute;
  top: 0;
  left: 0;
  image-rendering: pixelated;
}

.schuss-hud {
  position: absolute;
  top: 10px;
  left: 12px;
  right: 12px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  z-index: 1;
  pointer-events: none;
  color: #10223d;
  text-shadow: 2px 2px 0 #fff;
}

.schuss-hud b {
  font-size: 18px;
  font-weight: 400;
}

.schuss-pause {
  position: relative;
  pointer-events: auto;
  width: 44px;
  height: 44px;
  border: 3px solid #10223d;
  background: #fff;
  color: #10223d;
  font: inherit;
  box-shadow: 3px 3px 0 #10223d;
  cursor: pointer;
}

/* two bars, or a play triangle when paused */
.schuss-pause::before {
  content: '';
  position: absolute;
  inset: 11px 12px;
  background: linear-gradient(to right, #10223d 35%, transparent 35% 65%, #10223d 65%);
}

.schuss-pause.is-paused::before {
  inset: 10px 11px 10px 13px;
  background: #10223d;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
}

.schuss-popup {
  position: absolute;
  font-size: 10px;
  color: #d8312a;
  text-shadow:
    1px 1px 0 #fff,
    -1px -1px 0 #fff;
  white-space: nowrap;
  pointer-events: none;
  transform: translate(-50%, 0);
  animation: schuss-float-up 0.9s steps(6) forwards;
}

.schuss-popup.is-warning {
  font-size: 12px;
  color: #10223d;
}

@keyframes schuss-float-up {
  to {
    transform: translate(-50%, -40px);
    opacity: 0;
  }
}

.schuss-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: end center;
  padding: 24px 16px 9vh;
  background: linear-gradient(transparent 30%, rgb(16 34 61 / 35%));
}

.schuss-card {
  width: min(100%, 340px);
  padding: 22px 18px 20px;
  background: #10223d;
  border: 4px solid #fff;
  box-shadow: 6px 6px 0 rgb(16 34 61 / 35%);
  text-align: center;
}

.schuss-card h1 {
  margin: 0 0 16px;
  font-size: 32px;
  line-height: 1.05;
  color: #fff;
  text-shadow: 3px 3px 0 #d8312a;
}

.schuss-card h2,
.schuss-card .schuss-new-best {
  margin: 0 0 12px;
  font-size: 16px;
  line-height: 1.3;
  color: #ffcc2f;
}

.schuss-card p {
  margin: 0 0 14px;
  color: #d7e3f2;
}

.schuss-card .schuss-tip {
  font-size: 10px;
  color: #9fd0ea;
}

.schuss-final {
  margin: 4px 0 6px;
  font-size: 22px;
  line-height: 1.3;
}

.schuss-controls {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0 0 16px;
}

.schuss-controls span {
  padding: 10px 4px;
  border: 2px dashed #7d93b2;
}

.schuss-button {
  display: block;
  width: 100%;
  min-height: 48px;
  border: 3px solid #fff;
  background: #d8312a;
  color: #fff;
  font: inherit;
  font-size: 13px;
  box-shadow: 4px 4px 0 #000;
  cursor: pointer;
}

.schuss-button:disabled {
  opacity: 0.5;
}

@media (prefers-reduced-motion: reduce) {
  .schuss-popup {
    animation: none;
  }
}
</style>
