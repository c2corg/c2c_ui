<template>
  <div class="games pixel-game fills-window">
    <canvas ref="scene" class="games-scene" :aria-label="$gettext('Rain over the hut')" />
    <div class="games-card pixel-card">
      <h1>{{ $gettext('HUT GAMES') }}</h1>
      <p>{{ $gettext('Raining at the hut? Pick a game.') }}</p>
      <div class="games-tiles">
        <router-link :to="{ name: 'schuss' }" class="games-tile">
          <canvas ref="skier" class="games-icon" aria-hidden="true" />
          <span class="games-name">SCHUSS</span>
          <span class="games-about">{{ $gettext('Ski down, dodge the trees') }}</span>
          <span v-if="schussBest" class="games-best">{{ $gettext('Best:') }} {{ schussBest }}</span>
        </router-link>
        <router-link :to="{ name: 'barda' }" class="games-tile">
          <span v-if="!bardaBest" class="games-new">{{ $gettext('NEW') }}</span>
          <canvas ref="backpack" class="games-icon" aria-hidden="true" />
          <span class="games-name">BARDA</span>
          <span class="games-about">{{ $gettext('Pack the bag for the climb') }}</span>
          <span v-if="bardaBest" class="games-best">{{ $gettext('Best:') }} +{{ bardaBest }} m</span>
        </router-link>
      </div>
      <p v-if="appSettings.isMobileShell" class="games-offline">
        {{ $gettext('Both games stay on this phone, for when there is no network.') }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
// The hut games: a small chooser between Schuss (SchussView.vue) and Barda (BardaView.vue), with their best scores.
// Reached at /games, from the offline favourites when the network is gone (FavouritesView.vue)
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';

import { BACKPACK, PALETTE } from '@/js/barda/gear';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { loadBestScore } from '@/js/pixel-games/best-score';
import { loadPixelFont } from '@/js/pixel-games/font';
import { createHutScene } from '@/js/pixel-games/hut-scene';
import '@/js/pixel-games/pixel-game.css';
import { newCanvas, paintRows } from '@/js/pixel-games/sprite';
import { makeSkierIcon } from '@/js/schuss/sprites';
import { useAppSettingsStore } from '@/stores/app-settings';

defineOptions({ name: 'GamesView' });

const { $gettext } = useGlobalProperties();
const appSettings = useAppSettingsStore();

const scene = useTemplateRef<HTMLCanvasElement>('scene');
const skier = useTemplateRef<HTMLCanvasElement>('skier');
const backpack = useTemplateRef<HTMLCanvasElement>('backpack');
const schussBest = loadBestScore('c2c.schussBest');
const bardaBest = loadBestScore('c2c.bardaBest');
let hutScene: ReturnType<typeof createHutScene> | undefined;

/** Copies a picture into a canvas of the template, at its size */
function show(target: HTMLCanvasElement, picture: HTMLCanvasElement) {
  target.width = picture.width;
  target.height = picture.height;
  target.getContext('2d')?.drawImage(picture, 0, 0);
}

onMounted(() => {
  void loadPixelFont();
  hutScene = createHutScene(scene.value!);
  show(skier.value!, makeSkierIcon());
  const bag = newCanvas(16, 16);
  paintRows(bag.context, BACKPACK, PALETTE);
  show(backpack.value!, bag.canvas);
});

onBeforeUnmount(() => hutScene?.destroy());
</script>

<style scoped>
/* the rainy hut on top, the card over its snow field; the rest of the look is shared
   (src/js/pixel-games/pixel-game.css) */
.games {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 16px 24px;
  background: #f3f7fb;
  overflow-y: auto;
  touch-action: auto;
}

.games-scene {
  /* the card in sight under it, on a phone too */
  width: min(100vw, 480px, 48vh);
  margin: 0 -16px;
  aspect-ratio: 96 / 100;
  image-rendering: pixelated;
}

.games-card {
  position: relative;
  width: min(100%, 380px);
  margin-top: max(-90px, -18vw);
}

.games-tiles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.games-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px 6px 12px;
  background: #22345f;
  border: 3px solid #fff;
  box-shadow: 4px 4px 0 #000;
  color: #fff;
  text-decoration: none;
}

.games-tile:hover {
  background: #2c4374;
  color: #fff;
}

.games-tile:focus-visible {
  outline: 3px solid #ffcc2f;
  outline-offset: 3px;
}

.games-icon {
  width: 64px;
  height: 64px;
  image-rendering: pixelated;
}

.games-name {
  font-size: 13px;
  line-height: 1.3;
}

.games-about,
.games-best {
  font-size: 8px;
  line-height: 1.6;
  color: #d7e3f2;
}

.games-best {
  color: #ffcc2f;
}

.games-new {
  position: absolute;
  top: -12px;
  right: -10px;
  padding: 4px 6px;
  background: #ffcc2f;
  color: #10223d;
  font-size: 8px;
  line-height: 1;
  border: 2px solid #10223d;
}

.pixel-card .games-offline {
  margin: 18px 0 0;
  font-size: 8px;
  line-height: 1.8;
  color: #9fd0ea;
}
</style>
