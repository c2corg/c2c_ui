<template>
  <div class="section has-background-white-print">
    <loading-notification :promise="promise" />
    <masked-document-version-info
      v-if="document === null"
      :version="version"
      :document-type="documentType"
    ></masked-document-version-info>
    <document-view-header v-if="document" :document="document" :version="version" />
    <div v-if="document" class="columns is-block-print">
      <div class="column is-3 no-print" :class="{ 'is-wide-map': hasWideMap(document.activities) }">
        <map-box
          ref="mapBox"
          :document="document"
          @has-protection-area="hasProtectionArea = true"
          @protection-areas-crossed="crossedAreas = $event"
        />
        <avalanche-box :document="document" v-if="!$screen.isMobile" />
        <!-- on a phone the box is far down, above the last outings: its danger in one line, that leads to it -->
        <button
          v-else-if="avalancheSummary"
          type="button"
          class="box avalanche-summary"
          @click="avalancheBox?.$el.scrollIntoView({ behavior: scrollBehavior() })"
        >
          <icon-bra :size="40" :level="avalancheSummary.level" />
          <span class="avalanche-summary-text">
            <strong>{{ $gettext('Avalanche risk') }} {{ avalancheSummary.level }}/5</strong>
            <span class="avalanche-summary-regions">{{ avalancheSummary.regions }}</span>
          </span>
          <fa-icon icon="angle-down" />
        </button>
        <is-reachable-by-public-transports-box v-if="!isPrintingView" :document="document" />

        <tool-box :document="document" v-if="!$screen.isMobile" />
      </div>

      <div class="column is-9 is-12-print">
        <!-- CONTENT -->

        <div class="box">
          <div class="columns">
            <div class="column is-4">
              <activities-field :document="document" />
              <field-view :document="document" :field="fields.route_types" />
              <label-value v-if="durationsText" :label="$gettext('durations')">{{ durationsText }}</label-value>
              <field-view :document="document" :field="fields.rock_types" />
              <field-view :document="document" :field="fields.climbing_outdoor_type" />
              <field-view :document="document" :field="fields.configuration" />
              <field-view :document="document" :field="fields.slackline_type" />
            </div>

            <div class="column is-4">
              <label-value v-if="$documentUtils.hasRating(document)" :label="$gettext('ratings')">
                <document-rating :document="document" show-helper />
              </label-value>
              <label-value v-else-if="isEditable" :label="$gettext('ratings')">
                <edit-link :document="document" :lang="lang" />
              </label-value>

              <field-view v-if="document.glacier_gear != 'no'" :document="document" :field="fields.glacier_gear" />

              <input-orientation
                v-if="document.orientations && document.orientations.length"
                v-model="document.orientations"
                disabled
              />
            </div>

            <div class="column is-4">
              <double-numeric-field
                :document="document"
                :field1="fields.elevation_min"
                :field2="fields.elevation_max"
                :label="$gettext('elevation')"
              />

              <double-numeric-field
                :document="document"
                :field1="fields.height_diff_up"
                :field2="fields.height_diff_down"
                :label="$gettext('height_diff')"
                show-signs
              />

              <field-view :document="document" :field="fields.height_diff_difficulties" />
              <field-view :document="document" :field="fields.difficulties_height" />

              <field-view :document="document" :field="fields.height_diff_access" />
              <field-view :document="document" :field="fields.lift_access" />

              <field-view :document="document" :field="fields.route_length" :divisor="1000" unit="km" />

              <field-view :document="document" :field="fields.mtb_height_diff_portages" />
              <field-view :document="document" :field="fields.mtb_length_asphalt" :divisor="1000" unit="km" />
              <field-view :document="document" :field="fields.mtb_length_trail" :divisor="1000" unit="km" />

              <label-value v-if="document.cooked!.slope" :label="$gettext('slope')">
                {{ document.cooked!.slope }}
              </label-value>

              <field-view :document="document" :field="fields.slackline_height" />
            </div>
          </div>
        </div>

        <div class="box">
          <low-document-quality-banner
            v-if="isEditable && ['empty', 'draft'].includes(document.quality)"
            :document="document"
          />
          <markdown-section :document="document" :field="fields.summary" />
          <markdown-section v-if="locale!.route_history" :document="document" :field="fields.route_history" />
          <div v-else-if="showMissingHistoryBanner" class="notification is-info no-print missing-history-banner">
            <edit-link :document="document" :lang="lang" v-translate>
              History is missing, please provide it if you have information.
            </edit-link>
          </div>
          <markdown-section :document="document" :field="fields.description" />
          <markdown-section :document="document" :field="fields.slackline_anchor1" />
          <markdown-section :document="document" :field="fields.slackline_anchor2" />

          <markdown-section :document="document" :field="fields.remarks">
            <template v-if="hasProtectionArea" #after>
              <protection-areas-notice
                :areas="crossedAreas"
                :activities="document.activities"
                :swiss="!crossedAreas.length"
                @show-on-map="mapBox?.showProtectionAreas($event)"
              />
            </template>
          </markdown-section>
          <!-- a route of paragliding: the airspaces of its flight -->
          <airspaces-notice :document="document" />

          <!-- when to go, under the remarks: how crowded the route is by month -->
          <when-to-go-box v-if="!version && document.document_id" :document="document" />

          <fundraiser-banner :document="document" />

          <markdown-section :document="document" :field="fields.gear">
            <template v-if="Object.keys(gearArticles).length !== 0" #after>
              <div class="content automatic-gears">
                <ul>
                  <li v-for="(label, articleId) of gearArticles" :key="articleId">
                    <router-link :to="{ name: 'article', params: { id: articleId } }">
                      {{ label }}
                    </router-link>
                  </li>
                </ul>
              </div>
            </template>
          </markdown-section>

          <!-- the topos of other sites follow the text, added when the page is shown: not part of the document -->
          <markdown-section
            :document="document"
            :field="fields.external_resources"
            :class="{ 'no-print': !document.cooked!.external_resources }"
          >
            <template v-if="similarTopos.length" #after>
              <div class="content similar-topos no-print" data-test="similar-topos">
                <ul>
                  <li>
                    {{
                      $ngettext(
                        'Similar route spotted on the web:',
                        'Similar routes spotted on the web:',
                        similarTopos.length
                      )
                    }}
                    <ul>
                      <li v-for="topo of similarTopos" :key="topo.id">
                        <component
                          :is="topo.url ? 'a' : 'span'"
                          v-bind="
                            topo.url
                              ? { href: topo.url, target: '_blank', rel: 'noopener external', class: 'external-link' }
                              : {}
                          "
                        >
                          {{ topo.title || $gettext('Route on %{site}', { site: topo.site }) }}
                        </component>
                      </li>
                    </ul>
                  </li>
                </ul>
              </div>
            </template>
          </markdown-section>

          <div style="clear: both" />
        </div>

        <!-- useless on paper: not printed, and not loaded at all (stops, map) in the printing view -->
        <transports-box v-if="!isPrintingView" class="no-print" :document="document" />

        <routes-box :document="document" hide-buttons disable-activity-split />
        <images-box :document="document" />

        <avalanche-box
          v-if="$screen.isMobile"
          ref="avalancheBox"
          class="avalanche-box-target"
          :document="document"
          @summary="avalancheSummary = $event"
        />

        <recent-outings-box :document="document" />

        <tool-box :document="document" v-if="$screen.isMobile" />

        <comments-box :document="document" />
      </div>
      <document-print-license :document="document" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';

import AirspacesNotice from './utils/AirspacesNotice.vue';
import DocumentPrintLicense from './utils/DocumentPrintLicense.vue';
import DocumentViewHeader from './utils/DocumentViewHeader.vue';
import FundraiserBanner from './utils/FundraiserBanner.vue';
import LowDocumentQualityBanner from './utils/LowDocumentQualityBanner.vue';
import MaskedDocumentVersionInfo from './utils/MaskedDocumentVersionInfo.vue';
import ProtectionAreasNotice from './utils/ProtectionAreasNotice.vue';
import AvalancheBox, { type AvalancheSummary } from './utils/boxes/AvalancheBox.vue';
import CommentsBox from './utils/boxes/CommentsBox.vue';
import ImagesBox from './utils/boxes/ImagesBox.vue';
import IsReachableByPublicTransportsBox from './utils/boxes/IsReachableByPublicTransportsBox.vue';
import MapBox from './utils/boxes/MapBox.vue';
import RecentOutingsBox from './utils/boxes/RecentOutingsBox.vue';
import RoutesBox from './utils/boxes/RoutesBox.vue';
import ToolBox from './utils/boxes/ToolBox.vue';
import TransportsBox from './utils/boxes/TransportsBox.vue';
import WhenToGoBox from './utils/boxes/WhenToGoBox.vue';
import { documentViewProps, useDocumentView } from './utils/document-view';
import ActivitiesField from './utils/field-viewers/ActivitiesField.vue';
import DoubleNumericField from './utils/field-viewers/DoubleNumericField.vue';
import FieldView from './utils/field-viewers/FieldView.vue';
import LabelValue from './utils/field-viewers/LabelValue.vue';
import MarkdownSection from './utils/field-viewers/MarkdownSection.vue';
import { getGearArticles } from './utils/gear-articles';

import IconBra from '@/components/generics/icons/IconBra.vue';
import type { CrossedArea } from '@/components/map/protection-crossing';
import type { Route } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { scrollBehavior } from '@/js/reduced-motion';
import { hasWideMap } from '@/js/wide-map-activities';
import { useSimilarTopos } from '@/views/portals/metaskirando/use-other-sites';

const historyWorthActivities = [
  'snow_ice_mixed',
  'mountain_climbing',
  'rock_climbing',
  'ice_climbing',
  'via_ferrata',
  'slacklining',
];

const props = defineProps(documentViewProps);

const { $gettext, $ngettext } = useGlobalProperties();
const { isPrintingView, promise, documentType, fields, document, version, locale, lang, isEditable } =
  useDocumentView<Route>(props);

const similarTopos = useSimilarTopos(document);

const avalancheBox = useTemplateRef<InstanceType<typeof AvalancheBox>>('avalancheBox');
const avalancheSummary = ref<AvalancheSummary>();
// another route on the same page, or the box gone with the phone layout: not the danger it had told
watch([() => document.value?.document_id, avalancheBox], () => (avalancheSummary.value = undefined));

const hasProtectionArea = ref(false);
// the Biodiv'Sports areas that the route crosses, as its map tells them
const crossedAreas = ref<CrossedArea[]>([]);
// its map, which shows an area of the notice
const mapBox = useTemplateRef<InstanceType<typeof MapBox>>('mapBox');

// '1, 2 days', '10+ days': the plural form is the one of the last number
const durationsText = computed(() => {
  const durations = document.value?.durations;
  return durations?.length && fields.value.durations.isVisibleFor(document.value!)
    ? $ngettext('%{n} day', '%{n} days', parseInt(durations.at(-1)!, 10), { n: durations.join(', ') })
    : null;
});

const gearArticles = computed(() => getGearArticles(document.value!, $gettext));

const showMissingHistoryBanner = computed(() => {
  const doc = document.value!;

  if (!isEditable.value) {
    return false;
  }

  if (version.value || ['empty', 'draft'].includes(doc.quality)) {
    // hide notice if we are consulting an old version, or if low quality doc banner is already shown
    return false;
  }
  const activities = doc.activities ?? [];
  for (let act of historyWorthActivities) {
    if (activities.includes(act)) {
      return true;
    }
  }
  if (activities.includes('skitouring') && doc.ski_rating?.startsWith('5.')) {
    return true;
  }
  return false;
});
</script>

<style scoped>
.avalanche-summary {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.4rem 1rem 0.4rem 0;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.avalanche-summary-text {
  flex: 1;
  min-width: 0;
}
.avalanche-summary-regions {
  margin-left: 0.5rem;
  color: var(--app-text-muted);
}
/* not under the top bar of the page */
.avalanche-box-target {
  scroll-margin-top: calc(var(--c2c-header-height) + 0.5rem);
}
.missing-history-banner {
  overflow: hidden;
}

.protection-area-info {
  overflow: hidden;
  margin-bottom: 1.5rem;
}
.automatic-gears {
  margin-bottom: 1.5rem;
}
.similar-topos {
  clear: both;
  margin-bottom: 1.5rem;
}
@media print {
  .protection-area-info {
    margin: 0rem !important;
    padding: 0rem !important;
  }
}
</style>
