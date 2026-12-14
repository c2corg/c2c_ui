<template>
  <span
    class="favourite-button"
    role="button"
    tabindex="0"
    :title="label"
    :aria-label="label"
    @click="tap"
    @keydown.enter.prevent="tap"
    @keydown.space.prevent="tap"
  >
    <!-- outline when not a favourite, filled when it is -->
    <fa-icon :icon="favourite ? 'bookmark' : ['far', 'bookmark']" :class="favourite ? 'has-text-primary' : ''" />
    <!-- the one sign that the page opens without a network, read before walking out of coverage -->
    <!-- the dots of a spinner, turning: one more solid each eighth of its files downloaded, the others faint (all
         drawn, the ring looks centred) -->
    <span v-if="busy" class="offline-badge is-busy">
      <svg viewBox="-10 -10 20 20" class="progress-dots" aria-hidden="true">
        <circle
          v-for="(dot, index) of progressDots"
          :key="index"
          :cx="dot.x"
          :cy="dot.y"
          r="2.2"
          fill="currentColor"
          :opacity="dot.done ? 1 : 0.35"
        />
      </svg>
    </span>
    <span v-else-if="offlineEntry" class="offline-badge" :class="'is-' + badge">
      <fa-icon icon="arrow-down" />
    </span>
  </span>

  <!-- outside of the button: a click in the dialog must not tap it again -->
  <teleport to="body">
    <modal-card ref="dialog">
      <template #title>{{ $gettext('This topo is saved offline') }}</template>
      <div class="buttons favourite-choices">
        <button type="button" class="button is-fullwidth" @click="keepFavourite">
          {{ $gettext('Keep as favourite, remove the offline copy') }}
        </button>
        <button type="button" class="button is-fullwidth is-danger is-light" @click="removeBoth">
          {{ $gettext('Remove from favourites') }}
        </button>
      </div>
      <template #footer>
        <button type="button" class="button" @click="dialog?.hide()">{{ $gettext('Cancel') }}</button>
      </template>
    </modal-card>
  </teleport>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';

import ModalCard from '@/components/generics/modals/ModalCard.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { notify, notifyWithAction, toast } from '@/js/toast';
import { useFavouritesStore } from '@/stores/favourites';
import { useOfflineStore } from '@/stores/offline';
import { copyStateOf, formatPercent } from '@/views/user/favourite-rows';

// the document of the page, kept in the language it is shown in
const props = defineProps<{ documentType: string; documentId: number; lang: string; title: string }>();

const { $gettext, $language } = useGlobalProperties();
const favourites = useFavouritesStore();
const offline = useOfflineStore();
const dialog = useTemplateRef<InstanceType<typeof ModalCard>>('dialog');

const doc = computed(() => ({ type: props.documentType, id: props.documentId, lang: props.lang, title: props.title }));
const favourite = computed(() => favourites.isFavourite(props.documentType, props.documentId));
const busy = computed(() => offline.isDownloading(props.documentType, props.documentId));
// the copy of the user: on a shared computer, another one's copy is not theirs to remove
const offlineEntry = computed(() => favourites.copyOf(props.documentType, props.documentId) ?? null);

// the colour of the badge: fresh, an old copy, or one that may not open fully without a network
const badge = computed(() => copyStateOf(offlineEntry.value));
const percent = computed(() => offline.progressOf(props.documentType, props.documentId));
// 1 dot solid when the download starts, 8 when its files are all there: clockwise from the top
const DOTS = 8;
const progressDots = computed(() => {
  const solid = Math.max(1, Math.ceil(((percent.value ?? 0) * DOTS) / 100));
  return Array.from({ length: DOTS }, (_, index) => {
    const angle = (2 * Math.PI * index) / DOTS;
    return { x: 7 * Math.sin(angle), y: -7 * Math.cos(angle), done: index < solid };
  });
});

const label = computed(() => {
  if (busy.value) {
    return percent.value === null
      ? $gettext('Saving offline…')
      : $gettext('Saving offline… %{percent}', { percent: formatPercent(percent.value, $language.current) });
  }
  if (!favourite.value) {
    return $gettext('Add to favourites');
  }
  switch (badge.value) {
    case 'incomplete':
      return $gettext('In favourites, saved offline: incomplete, download it again from Favourites');
    case 'old':
    case 'very-old':
      return $gettext('In favourites, saved offline: an old copy, download it again from Favourites');
    case 'fresh':
      return $gettext('In favourites, saved offline');
    default:
      return $gettext('Remove from favourites');
  }
});

const failed = () => toast({ message: $gettext('An error occurred, please try again'), type: 'is-danger' });

function saveOffline() {
  favourites.saveOffline(doc.value).then(
    () => notify($gettext('Saved offline'), 'is-success'),
    () => notify($gettext('Download failed: check the network and try again'), 'is-warning')
  );
}

async function add() {
  try {
    await favourites.add(doc.value);
  } catch {
    return failed();
  }
  const text = favourites.isLogged
    ? $gettext('Added to favourites.')
    : $gettext('Added to favourites.') + ' ' + $gettext('Saved on this device only.');
  // taking the topo to the mountain is a second, explicit step, offered right away
  notifyWithAction(text, $gettext('Also save offline'), saveOffline);
}

async function remove() {
  const folderId = favourites.find(props.documentType, props.documentId)?.folderId ?? null;
  try {
    await favourites.remove(props.documentType, props.documentId);
  } catch {
    return failed();
  }
  notifyWithAction($gettext('Removed from favourites.'), $gettext('Undo'), () =>
    favourites.add(doc.value, folderId).catch(failed)
  );
}

async function tap() {
  if (busy.value) {
    return;
  }
  if (!favourite.value) {
    await add();
  } else if (offlineEntry.value) {
    dialog.value?.show();
  } else {
    await remove();
  }
}

async function keepFavourite() {
  dialog.value?.hide();
  await favourites.removeOfflineCopy(props.documentType, props.documentId).catch(failed);
  notify($gettext('Offline copy removed. The topo stays in your favourites.'), 'is-info');
}

async function removeBoth() {
  dialog.value?.hide();
  await remove();
}

defineExpose({ tap });
</script>

<style scoped>
/* the pointer and the hover colour of the header buttons: its scoped styles miss this component, which has two roots
   (the button and its dialog) */
.favourite-button {
  position: relative;
  display: inline-block;
  cursor: pointer;
}

.favourite-button:hover {
  color: var(--c2c-black);
}

/* bottom right of the bookmark: a white arrow on the colour of the state of the copy. Under .favourite-button, to
   win over the fixed width the header gives every icon (DocumentViewHeader.vue) */
.favourite-button .offline-badge {
  position: absolute;
  right: -0.05em;
  bottom: -0.1em;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 0.62em;
  height: 0.62em;
  border: 1.5px solid var(--c2c-white);
  border-radius: 50%;
  background: var(--c2c-green);
  color: var(--c2c-white);
  font-size: 1em;

  & :deep(svg) {
    width: 0.38em;
    height: 0.38em;
  }

  &.is-old {
    background: var(--c2c-yellow);
  }

  &.is-very-old {
    /* --c2c-danger 65% on white, precomputed: color-mix() needs Chrome 111 and Safari 16.2 (.browserslistrc) */
    background: hsl(348, 86%, 75%);
  }

  &.is-incomplete {
    background: var(--c2c-danger);
  }

  &.is-busy {
    background: var(--c2c-grey);
  }

  .progress-dots {
    animation: progress-dots-turn 1s steps(8) infinite;
  }
}

@keyframes progress-dots-turn {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .favourite-button .offline-badge .progress-dots {
    animation: none;
  }
}

.favourite-choices {
  flex-direction: column;
}
</style>
