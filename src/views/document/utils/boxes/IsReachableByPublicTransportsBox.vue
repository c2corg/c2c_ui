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
import { computed, ref, watch } from 'vue';

import transportService from '@/js/apis/transport-service';
import { documentProperty, useDocumentType } from '@/js/properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps({ ...documentProperty });

const { documentType } = useDocumentType(props);

const showAccessibilityInfo = ref(false);

/** Returns only access points */
const accessWaypoints = computed<C2cDocument[]>(() => {
  if (documentType.value === 'waypoint' && props.document.waypoint_type === 'access') {
    // access waypoint
    return [props.document];
  } else {
    // for other types of documents, return the waypoints of type access associated (if any)
    return props.document?.associations?.waypoints?.filter((doc) => doc && doc.waypoint_type === 'access') ?? [];
  }
});

/** Whether one of the access waypoints is served (the answer of an older document is dropped) */
async function checkAccessibility() {
  const document = props.document;
  const ids = accessWaypoints.value.map((wp) => wp.document_id).filter((id): id is number => Boolean(id));
  const reachable = ids.length !== 0 && (await transportService.isAnyReachable(ids));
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
:global(html) {
  scroll-behavior: smooth;
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): a dark box, its title light */
html[data-theme='dark'] .accessible-transport-box .accessible-transport {
  background-color: var(--app-dark-surface);
}
</style>
