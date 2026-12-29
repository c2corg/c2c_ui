<template>
  <!-- an area of the notice: a line to unfold, or all of it at once -->
  <component :is="foldable ? 'details' : 'div'" class="protection-area" :open="foldable && open ? true : undefined">
    <component :is="foldable ? 'summary' : 'p'" class="protection-area-header">
      <span class="protection-area-summary">
        <span class="protection-area-name">
          <!-- a dot stays at the end of a line, before what goes to the next: all the details together -->
          <strong>{{ area.title }}</strong><template v-if="details.length"
            >&nbsp;·
            <span class="protection-area-details">
              <template v-for="(detail, i) of details" :key="detail.name"
                ><template v-if="i">&nbsp;· </template
                ><component
                  :is="detail.strong ? 'strong' : 'span'"
                  :class="`protection-area-detail protection-area-${detail.name}`"
                  :title="detail.title"
                  >{{ detail.text }}</component
                ></template
              >
            </span></template
          >
        </span>
        <!-- folded: its signs; unfolded, the same at the same place, with what they mean -->
        <span v-if="foldable && area.rules.length" class="protection-area-signs" aria-hidden="true">
          <span v-for="rule of area.rules" :key="rule.code" :title="biodivRuleName(rule)">
            <protection-area-sign :rule="rule" />
          </span>
        </span>
      </span>
      <!-- not heard by the page: the map closes its card at a click outside it -->
      <button
        type="button"
        class="button protection-area-show"
        :title="$gettext('Show on the map')"
        :aria-label="$gettext('Show on the map')"
        @click.stop="$emit('show-on-map')"
      >
        <fa-icon icon="map-marker-alt" />
      </button>
    </component>
    <div class="protection-area-content">
      <protection-area-rules v-if="area.rules.length" :rules="area.rules" />
      <slot />
      <p v-for="(paragraph, i) of text" :key="i" class="protection-area-description">
        {{ paragraph }}
      </p>
      <button v-if="isShortened" type="button" class="protection-area-more" @click="$emit('whole-text')" v-translate>
        Learn more
      </button>
      <p class="protection-area-source">
        {{ $gettext(biodivKindOf(area.kind).label) }}
        <template v-if="area.infoUrl">
          ·
          <a :href="area.infoUrl" class="external-link" target="_blank" rel="noopener" v-translate
            >Official information</a
          >
        </template>
      </p>
    </div>
  </component>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import ProtectionAreaRules from './ProtectionAreaRules.vue';
import ProtectionAreaSign from './ProtectionAreaSign.vue';

import { biodivKindOf, biodivRuleName } from '@/components/map/biodiv-areas';
import type { CrossedArea } from '@/components/map/protection-crossing';

// what follows the name of an area
export interface AreaDetail {
  name: string;
  text: string | null;
  strong?: boolean;
  title?: string;
}

defineProps({
  area: {
    type: Object as PropType<CrossedArea>,
    required: true,
  },
  details: {
    type: Array as PropType<AreaDetail[]>,
    required: true,
  },
  // its paragraphs, only the beginning when it is shortened
  text: {
    type: Array as PropType<string[]>,
    required: true,
  },
  isShortened: {
    type: Boolean,
    default: false,
  },
  foldable: {
    type: Boolean,
    default: false,
  },
  // unfolded from the start
  open: {
    type: Boolean,
    default: false,
  },
});

defineEmits<{ 'show-on-map': []; 'whole-text': [] }>();
</script>

<style scoped>
/* the name, the period, how close it is and the signs; the button at the other end, halfway up */
.protection-area-header {
  align-items: center;
}

.protection-area-summary {
  flex: 1;
  min-width: 0;
}

/* together on the next line when the name is long, and each whole when they need two */
.protection-area-details,
.protection-area-detail {
  display: inline-block;
}

.protection-area-details {
  font-size: 0.875rem;
}

/* as the buttons of the filters of the lists; lighter than them on the dark theme, to be seen on the notice */
.protection-area-show {
  --app-dark-surface: #454545;
  --app-dark-surface-hover: #555;
  --app-dark-border: #777;

  width: 2rem;
  height: 2rem;
  margin: -0.125rem 0;
  flex: none;
  padding: 0;
  color: var(--c2c-link-text);
}

.protection-area-signs {
  display: flex;
  flex-wrap: wrap;
  margin-top: 0.375rem;
  gap: var(--sign-gap);
}

.protection-area-signs > span {
  width: var(--sign-size);
  height: var(--sign-size);
  font-size: 1.25rem;
}

details[open] > summary .protection-area-signs {
  display: none;
}

.protection-area-description {
  margin: 0.375rem 0;
  overflow-wrap: anywhere; /* the address of a decree, longer than the line of a phone */
}

.protection-area-source {
  font-size: 0.875rem;
}

/* a link, high enough for a finger */
.protection-area-more {
  display: inline-flex;
  align-items: center;
  min-height: 1.75rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-link-text);
  font: inherit;
  font-size: 0.875rem;
  cursor: pointer;
}

.protection-area-more:hover {
  text-decoration: underline;
}

.protection-area-more:focus-visible,
.protection-area-show:focus-visible {
  outline: 2px solid var(--c2c-primary);
  outline-offset: 2px;
}
</style>
