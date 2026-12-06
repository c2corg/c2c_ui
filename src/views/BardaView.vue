<template>
  <div class="barda pixel-game fills-window">
    <canvas ref="canvas" class="barda-canvas" :aria-label="$gettext('Backpack to pack')" />
    <div v-show="screen !== 'start'" class="pixel-hud">
      <span>
        <b>+{{ metres }} m</b>
        <span class="barda-stage">{{ stageName }}</span>
      </span>
      <!-- drawn in CSS: the pixel font has no good pause or play glyph -->
      <button
        type="button"
        class="pixel-pause"
        :class="{ 'is-paused': screen === 'paused' }"
        :aria-label="screen === 'paused' ? $gettext('Resume') : $gettext('Pause')"
        @click="togglePause"
      />
    </div>
    <template v-if="labels">
      <span class="barda-label" :style="labelStyle(labels.next)">{{ $gettext('NEXT') }}</span>
      <span class="barda-label" :style="labelStyle(labels.pocket)">{{ $gettext('POCKET') }}</span>
    </template>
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
          <h1>BARDA</h1>
          <p>
            {{
              $gettext(
                'Tomorrow, the summit. Tonight, pack the bag. Fill a whole row and the strap cinches it: every row packed is metres climbed.'
              )
            }}
          </p>
          <div class="pixel-controls">
            <span>{{ $gettext('Drag to move') }}</span>
            <span>{{ $gettext('Tap to turn') }}</span>
            <span>{{ $gettext('Swipe down to drop') }}</span>
            <span>{{ $gettext('Tap the pocket to keep') }}</span>
          </div>
          <p class="pixel-tip">{{ $gettext('A marmot? Tap it before it bites.') }}</p>
          <button type="button" class="pixel-button" @click="start">{{ $gettext('Start') }}</button>
          <p v-if="best" class="mt-3 mb-0">{{ $gettext('Best:') }} +{{ best }} m</p>
          <router-link :to="{ name: 'games' }" class="pixel-back">{{ $gettext('Back to games') }}</router-link>
        </template>
        <template v-else-if="screen === 'over'">
          <h2>{{ $gettext('The bag won’t close') }}</h2>
          <div class="pixel-final">+{{ metres }} m</div>
          <p>{{ $gettext('Reached:') }} {{ stageName }}</p>
          <p v-if="newBest" class="pixel-new-best">{{ $gettext('New best!') }}</p>
          <p v-else-if="best">{{ $gettext('Best:') }} +{{ best }} m</p>
          <p class="pixel-tip">{{ tip }}</p>
          <button type="button" class="pixel-button" :disabled="!againReady" @click="start">
            {{ $gettext('Pack again') }}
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
// A packing game for the evening at the hut: the game itself is src/js/barda/game.ts; here are its screens, texts and
// best score. Reached at /barda, from the hut games' chooser (GamesView.vue)
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';

import { type Barda, type BardaPopup, createBarda } from '@/js/barda/game';
import type { Stage } from '@/js/barda/rules';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { loadBestScore, saveBestScore } from '@/js/pixel-games/best-score';
import { loadPixelFont } from '@/js/pixel-games/font';
import '@/js/pixel-games/pixel-game.css';

const BEST_SCORE_KEY = 'c2c.bardaBest';

defineOptions({ name: 'BardaView' });

const { $gettext } = useGlobalProperties();

interface Point {
  x: number;
  y: number;
}

const canvas = useTemplateRef<HTMLCanvasElement>('canvas');
const screen = ref<'start' | 'paused' | 'over' | null>('start');
const metres = ref(0);
const stage = ref<Stage>('valley');
const best = ref(loadBestScore(BEST_SCORE_KEY));
const newBest = ref(false);
const againReady = ref(false);
const tip = ref('');
const labels = ref<{ next: Point; pocket: Point; scale: number } | null>(null);
const popups = ref<{ id: number; text: string; x: number; y: number; warning: boolean }[]>([]);
let popupId = 0;
let game: Barda | undefined;

const stageName = computed(
  () =>
    ({
      valley: $gettext('Valley'),
      forest: $gettext('Forest'),
      hut: $gettext('Hut'),
      glacier: $gettext('Glacier'),
      ridge: $gettext('Ridge'),
      summit: $gettext('Summit'),
    })[stage.value]
);

const tips = () => [
  $gettext('Heavy things close to your back.'),
  $gettext('Rope, axe, crampons. Then the chocolate.'),
  $gettext('Check your headlamp batteries.'),
  $gettext('The forecast is pinned by the stove.'),
  $gettext('Weigh your bag. Take one thing out.'),
  $gettext('Breakfast is at four. Go to bed.'),
  $gettext('Keep the marmots out of the side pockets.'),
];

/** The labels of the lid's windows, 5 canvas pixels high */
const labelStyle = ({ x, y }: Point) => ({
  left: `${x}px`,
  top: `${y}px`,
  fontSize: `${labels.value!.scale * 5}px`,
});

function showPopup(text: string, x: number, y: number, warning = false) {
  const id = ++popupId;
  popups.value.push({ id, text, x, y, warning });
  setTimeout(() => (popups.value = popups.value.filter((popup) => popup.id !== id)), 900);
}

function popupText(kind: BardaPopup, value: number): [string, boolean] {
  switch (kind) {
    case 'rows':
      return [`+${value} m`, false];
    case 'perfect':
      return [$gettext('Perfect pack!'), false];
    case 'stage':
      return [stageName.value, false];
    case 'rare':
      return [$gettext('Who packed that?'), false];
    case 'marmot':
      return [$gettext('Marmot!'), true];
    case 'shoo':
      return [`${$gettext('Shoo!')} +${value} m`, false];
    case 'munch':
      return [$gettext('Munch!'), true];
  }
}

function start() {
  screen.value = null;
  metres.value = 0;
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

const onKey = (event: KeyboardEvent) => {
  if (event.key === 'p' || event.key === 'Escape') {
    togglePause();
  }
};

onMounted(() => {
  void loadPixelFont();
  game = createBarda(canvas.value!, {
    score: (value, reached) => {
      metres.value = value;
      stage.value = reached;
    },
    popup: (kind, x, y, value) => {
      const [text, warning] = popupText(kind, value);
      showPopup(text, x, y, warning);
      if (kind === 'munch') {
        navigator.vibrate?.(60);
      }
    },
    layout: (next, pocket, scale) => (labels.value = { next, pocket, scale }),
    gameOver: (final, reached) => {
      metres.value = final;
      stage.value = reached;
      newBest.value = final > best.value;
      if (newBest.value) {
        best.value = final;
        saveBestScore(BEST_SCORE_KEY, final);
      }
      const all = tips();
      tip.value = all[Math.floor(Math.random() * all.length)];
      navigator.vibrate?.(120);
      // a thumb still on the screen does not start again at once
      againReady.value = false;
      setTimeout(() => (againReady.value = true), 600);
      screen.value = 'over';
    },
  });
  document.addEventListener('visibilitychange', pauseWhenHidden);
  addEventListener('blur', pause);
  addEventListener('keydown', onKey);
});

onBeforeUnmount(() => {
  game?.destroy();
  document.removeEventListener('visibilitychange', pauseWhenHidden);
  removeEventListener('blur', pause);
  removeEventListener('keydown', onKey);
});
</script>

<style scoped>
/* the game takes the page under the navigation (.fills-window, App.vue), in the hut: white ink on the plank wall;
   the rest of the look is shared (src/js/pixel-games/pixel-game.css) */
.barda {
  --pixel-hud-ink: #fff;
  --pixel-hud-shadow: #10223d;

  background: #6b4423;
}

.barda-canvas {
  position: absolute;
  top: 0;
  left: 0;
  image-rendering: pixelated;
}

.barda-stage {
  display: block;
  margin-top: 6px;
  font-size: 10px;
  color: #ffcc2f;
}

/* on the wood: yellow ink, a warning in white */
.barda .pixel-popup {
  font-size: 12px;
  color: #ffcc2f;
  text-shadow: 2px 2px 0 #1a1a22;
}

.barda .pixel-popup.is-warning {
  color: #fff;
}

.barda-label {
  position: absolute;
  line-height: 1;
  color: #fff;
  transform: translateX(-50%);
  text-shadow: 1px 1px 0 #1a1a22;
  pointer-events: none;
}
</style>
