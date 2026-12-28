<template>
  <!-- on a phone, one line of links under the title of a long page, that scrolls sideways -->
  <nav
    v-show="sections.length >= MIN_SECTIONS"
    ref="nav"
    class="section-links no-print"
    :aria-label="$gettext('Sections of the page')"
  >
    <button
      v-for="({ label, element }, i) of sections"
      :key="i"
      type="button"
      class="button is-small is-rounded"
      @click="scrollTo(element)"
    >
      {{ label }}
    </button>
  </nav>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import debounce from '@/js/debounce';
import { uppercaseFirstLetter } from '@/js/vue-plugins/filters';

interface Section {
  label: string;
  element: HTMLElement;
}

// a page with fewer sections has little to scroll through
const MIN_SECTIONS = 3;
// the titles of the sections (the images have none), but not those of the closed popups of the page
const SECTIONS = ':is(.title.is-2, .avalanche-box > .title, .image-box):not(.modal *)';

const { $gettext } = useGlobalProperties();
const nav = useTemplateRef<HTMLElement>('nav');
const sections = shallowRef<Section[]>([]);

// read in the page: each section decides by itself whether it shows, some once their data are there
function readSections() {
  const page = nav.value?.closest('.section');
  const found = [...(page?.querySelectorAll<HTMLElement>(SECTIONS) ?? [])].map((element) => ({
    label: element.matches('.image-box')
      ? uppercaseFirstLetter($gettext('images'))
      : element.textContent.trim().replace(/\s+/g, ' '),
    element,
  }));
  const same = (section: Section, i: number) =>
    section.label === sections.value[i]?.label && section.element === sections.value[i].element;
  // the links are in the page: written only when they change, or it would never end
  if (found.length !== sections.value.length || !found.every(same)) {
    sections.value = found;
  }
}

const observer = new MutationObserver(debounce(readSections, 200));
onMounted(() => {
  readSections();
  const page = nav.value!.closest('.section');
  if (page) observer.observe(page, { childList: true, subtree: true });
});
onBeforeUnmount(() => observer.disconnect());

// not under the top bar
function scrollTo(element: HTMLElement) {
  element.style.scrollMarginTop = 'calc(var(--c2c-header-height) + 1rem)';
  element.scrollIntoView({ behavior: 'smooth' });
}
</script>

<style scoped>
.section-links {
  display: flex;
  gap: 0.35rem;
  margin-bottom: 0.75rem;
  overflow-x: auto;
  scrollbar-width: none;

  .button {
    flex: none;
    height: 2.25rem;
  }
}
</style>
