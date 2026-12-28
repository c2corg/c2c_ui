<template>
  <!-- the signs side by side, and under them what one means: the first, that matters most to the practice, then the one
       under the pointer or tapped -->
  <div>
    <ul class="protection-area-rules">
      <li v-for="rule of rules" :key="rule.code">
        <button
          type="button"
          class="protection-area-rule"
          :class="{ 'is-active': rule === activeRule }"
          :aria-label="biodivRuleName(rule)"
          :aria-pressed="rule === activeRule"
          @mouseenter="activeCode = rule.code"
          @focus="activeCode = rule.code"
          @click="activeCode = rule.code"
        >
          <img v-if="rulePictogram(rule)" :src="rulePictogram(rule)!" alt="" loading="lazy" />
          <span v-else class="protection-area-rule-fallback"><fa-icon :icon="ruleFallbackIcon(rule)" /></span>
        </button>
      </li>
    </ul>
    <p class="protection-area-rule-tip" aria-live="polite">
      <strong>{{ biodivRuleName(activeRule) }}</strong>
      <template v-if="ruleTip(activeRule, $gettext)"> · {{ ruleTip(activeRule, $gettext) }}</template>
      <em v-if="places?.[activeRule.code]" class="protection-area-rule-places">{{ places[activeRule.code] }}</em>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, type PropType } from 'vue';

import { ruleFallbackIcon, rulePictogram, ruleTip } from '@/components/map/biodiv-advice';
import { biodivRuleName, type BiodivRule } from '@/components/map/biodiv-areas';

const props = defineProps({
  // the regulations to show, at least one
  rules: {
    type: Array as PropType<BiodivRule[]>,
    required: true,
  },
  // where each one applies, by its code: for the regulations of several areas
  places: {
    type: Object as PropType<Record<string, string> | null>,
    default: null,
  },
});

const activeCode = ref<string | null>(null);
const activeRule = computed(() => props.rules.find(({ code }) => code === activeCode.value) ?? props.rules[0]!);
</script>

<style scoped>
/* the signs of the regulations, as the parks have them (a yellow sign on a green square) */
.protection-area-rules {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.5rem 0;
}

.protection-area-rule {
  display: block;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  cursor: help;
}

.protection-area-rule img,
.protection-area-rule .protection-area-rule-fallback {
  display: flex;
  width: 100%;
  height: 100%;
  border-radius: 4px;
  font-size: 1.25rem;
}

.protection-area-rule:focus-visible,
.protection-area-rule.is-active {
  outline: 2px solid var(--c2c-primary);
  outline-offset: 2px;
}

/* room for two lines: the page does not move from a sign to the next */
.protection-area-rule-tip {
  color: var(--c2c-text);
  min-height: 3em;
  font-size: 0.875rem;
}

/* the colours of the pictograms of Biodiv'Sports */
.protection-area-rule-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(0, 113, 60);
  color: rgb(255, 221, 0);
}

.protection-area-rule-places {
  display: block;
}
</style>
