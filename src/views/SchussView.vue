<template>
  <div class="schuss pixel-game fills-window">
    <canvas ref="canvas" class="schuss-canvas" :aria-label="$gettext('Ski slope')" />
    <div class="pixel-hud">
      <b>{{ score }}</b>
      <!-- drawn in CSS: the pixel font has no good pause or play glyph -->
      <button
        type="button"
        class="pixel-pause"
        :class="{ 'is-paused': screen === 'paused' }"
        :aria-label="screen === 'paused' ? $gettext('Resume') : $gettext('Pause')"
        @click="togglePause"
      />
    </div>
    <div
      v-for="popup of popups"
      :key="popup.id"
      class="pixel-popup"
      :class="{ 'is-warning': popup.warning }"
      :style="{ left: `${popup.x}px`, top: `${popup.y}px` }"
    >
      {{ popup.text }}
    </div>

    <div v-if="screen" class="pixel-overlay">
      <div class="pixel-card">
        <template v-if="screen === 'start'">
          <h1>SCHUSS</h1>
          <p>
            {{
              $gettext(
                'Ski down. Dodge trees, rocks and crevasses. Pass between the gates for a bonus. Beware of the yeti.'
              )
            }}
          </p>
          <div class="pixel-controls">
            <span>{{ $gettext('Hold your thumb left or right of the skier') }}</span>
            <span>{{ $gettext('Tap to jump over cliffs') }}</span>
          </div>
          <button type="button" class="pixel-button" @click="start">{{ $gettext('Start') }}</button>
          <p v-if="best" class="mt-3 mb-0">{{ $gettext('Best score:') }} {{ best }}</p>
          <router-link :to="{ name: 'games' }" class="pixel-back">{{ $gettext('Back to games') }}</router-link>
        </template>
        <template v-else-if="screen === 'over'">
          <h2>{{ crashReason }}</h2>
          <div class="pixel-final">{{ score }}</div>
          <p v-if="newBest" class="pixel-new-best">{{ $gettext('New best score!') }}</p>
          <p v-else>{{ $gettext('Best score:') }} {{ best }}</p>
          <p class="pixel-tip">{{ tip }}</p>
          <button type="button" class="pixel-button" :disabled="!againReady" @click="start">
            {{ $gettext('Ski again') }}
          </button>
          <router-link :to="{ name: 'games' }" class="pixel-back">{{ $gettext('Back to games') }}</router-link>
        </template>
        <template v-else>
          <h2>{{ $gettext('Paused') }}</h2>
          <button type="button" class="pixel-button" @click="resume">{{ $gettext('Resume') }}</button>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// A small ski game for the hut on a rainy day: the game itself is src/js/schuss/game.ts; here are its screens, texts
// and best score. Reached at /schuss, and from the hut games' chooser (GamesView.vue)
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { loadBestScore, saveBestScore } from '@/js/pixel-games/best-score';
import { loadPixelFont } from '@/js/pixel-games/font';
import '@/js/pixel-games/pixel-game.css';
import { type CrashKind, createSchuss, type Schuss } from '@/js/schuss/game';

const BEST_SCORE_KEY = 'c2c.schussBest';

defineOptions({ name: 'SchussView' });

const { $gettext } = useGlobalProperties();

const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const screen = ref<'start' | 'paused' | 'over' | null>('start');
const score = ref(0);
const best = ref(loadBestScore(BEST_SCORE_KEY));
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
  void loadPixelFont();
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
        saveBestScore(BEST_SCORE_KEY, final);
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
/* the game takes the page under the navigation (.fills-window, App.vue), on snow; the rest of the look is shared
   (src/js/pixel-games/pixel-game.css) */
.schuss {
  background: #f3f7fb;
}

.schuss-canvas {
  position: absolute;
  top: 0;
  left: 0;
  image-rendering: pixelated;
}
</style>
