<template>
  <div v-if="showAccessibilityInfo" class="box accessible-transport-box">
    <a href="#public-transport-scroll">
      <div class="accessible-transport">
        <img class="public-transports-bus" src="@/assets/img/boxes/public_transport.svg" alt="" />
        <div class="info-content">
          <!-- not a heading: the documents' section headings are h2, an h3 here skipped a level -->
          <p class="info-title">{{ $gettext('Accessible by public transport') }}</p>
          <p class="plan-link">{{ $gettext('Plan my trip →') }}</p>
        </div>
      </div>
    </a>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

import transportService, { accessWaypointIds } from '@/js/apis/transport-service';
import { documentProperty } from '@/js/properties';

const props = defineProps({ ...documentProperty });

const showAccessibilityInfo = ref(false);

/** Whether one of the access waypoints is served (the answer of an older document is dropped) */
async function checkAccessibility() {
  const document = props.document;
  const reachable = await transportService.isAnyReachable(accessWaypointIds(document));
  if (document === props.document) showAccessibilityInfo.value = reachable;
}

watch(() => props.document, checkAccessibility, { deep: true, immediate: true });
</script>

<style scoped>
.accessible-transport-box {
  border: 3px solid var(--c2c-green);
  border-radius: 2px;
  .accessible-transport {
    display: flex;
    align-items: center;
    background-color: var(--c2c-white);
    gap: 10px;

    .public-transports-bus {
      width: 40px;
      height: 40px;
      margin-right: 8px;
      padding: 8px;
      background-color: var(--c2c-green);
      border-radius: 4px;
    }

    .info-content {
      .info-title {
        font-size: 15px;
        color: var(--c2c-grey-darker);
        margin: 0 0 0px 0;
        font-weight: bold;
      }

      .plan-link {
        color: #4a8fd6;
        font-size: 15px;

        &:hover {
          text-decoration: underline;
        }
      }
    }
  }
}
@media (prefers-reduced-motion: no-preference) {
  :global(html) {
    scroll-behavior: smooth;
  }
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): a dark box, its title light */
@media screen {
  html[data-theme='dark'] .accessible-transport-box .accessible-transport {
    background-color: var(--app-dark-surface);
  }
}
</style>
