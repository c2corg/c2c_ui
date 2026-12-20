<template>
  <!-- The trace of an outing comes from the user's watch (Strava, Garmin, Suunto...) through the tracking service of
       camptocamp.org. Nothing while it loads, nor when the service cannot be reached (no network): the file import on
       the map stays -->
  <div v-if="state === 'connect'" class="trace-picker-hint">
    <fa-icon icon="route" />
    {{ $gettext('Find here the traces of your Strava, Garmin, Suunto... activities.') }}
    <router-link :to="{ name: 'trackers' }">{{ $gettext('Connect my account') }}</router-link>
  </div>
  <!-- the activities of one day: the start day the user entered, else today, else yesterday. Older ones, or a GPS
       file: the "Upload a GPS track" window of the map, opened from here too -->
  <div v-else-if="state === 'list' && shown" class="field trace-picker">
    <p id="trace-picker-label" class="label">
      <fa-icon icon="route" />
      {{ title }}
    </p>
    <ul aria-labelledby="trace-picker-label">
      <li v-for="activity of shown.activities" :key="activity.id" :class="{ 'is-picked': activity.id === pickedId }">
        <span class="trace-picker-time">{{ $dateUtils.toLocalizedString(ownWallClock(activity.date), 'HH:mm') }}</span>
        <span class="trace-picker-name">{{ activity.name || activity.type[$language.current ?? ''] }}</span>
        <span class="trace-picker-figures">{{ figuresOf(activity) }}</span>
        <button
          type="button"
          class="button is-small"
          :class="activity.id === pickedId ? 'is-primary' : 'is-primary is-light'"
          :aria-pressed="activity.id === pickedId"
          :disabled="loadingId !== null"
          @click="pick(activity)"
        >
          <fa-icon
            :icon="loadingId === activity.id ? 'spinner' : activity.id === pickedId ? 'circle-check' : 'route'"
            :spin="loadingId === activity.id"
          />
          <span>{{ activity.id === pickedId ? $gettext('Track used') : $gettext('Use this track') }}</span>
        </button>
      </li>
    </ul>
    <p class="help">
      {{
        $gettext('Its track fills the date, distance, elevation gain and activity, where you have not entered them.')
      }}
      <a href="#" role="button" class="trace-picker-more" @click.prevent="emit('more')">
        {{ $gettext('Pick an older activity, or upload a GPS file') }}
      </a>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';

import trackingService, { type Activity, type Geometry } from '@/js/apis/tracking-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatLength, formatNumber } from '@/js/length-format';
import { ownWallClock } from '@/js/time-zone';
import { toast } from '@/js/toast';

const props = defineProps<{
  pickedId: number | null;
  // the start day of the outing (YYYY-MM-DD), if there is one
  day?: string | null;
}>();
const emit = defineEmits<{
  pick: [{ activity: Activity; geometry: Geometry }];
  // the other activities of the tracker, or a GPS file
  more: [];
}>();

const { $gettext, $user, $language, $dateUtils } = useGlobalProperties();

// new lines push the form under a finger that was aiming at it: no pick that soon after they appear
const SETTLE_MS = 1000;

const state = ref<'connect' | 'list' | null>(null);
const activities = ref<Activity[]>([]);
const today = ref(new Date());
const loadingId = ref<number | null>(null);
let shownAt = 0;
let loads = 0;
let loadErrorShown = false;

async function load() {
  const userId = $user.id!;
  const n = ++loads;
  try {
    const { data: status } = await trackingService.getStatus(userId);
    if (n !== loads) {
      return;
    }
    if (!Object.values(status ?? {}).includes('configured')) {
      state.value = 'connect';
      return;
    }
    const { data: list } = await trackingService.getActivities(userId, $language.current ?? undefined);
    if (n !== loads) {
      return;
    }
    today.value = new Date();
    activities.value = [...(list ?? [])].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    state.value = 'list';
  } catch (error) {
    // no network, service unavailable: the file import stays, but the failure is not silent: once, as the list
    // is loaded again each time the page is shown
    console.error('Error retrieving tracking activities :', error);
    if (!loadErrorShown) {
      loadErrorShown = true;
      toast({
        message: $gettext('The activities of your tracker could not be retrieved'),
        type: 'is-danger',
        position: 'center',
      });
    }
  }
}

const dayOf = (date: Date | string) => $dateUtils.toLocalizedString(date, 'YYYY-MM-DD');

// the activities of the start day of the outing if there is one, else of today, else of yesterday: latest first
const shown = computed(() => {
  const yesterday = new Date(today.value);
  yesterday.setDate(yesterday.getDate() - 1);
  const [todayDay, yesterdayDay] = [dayOf(today.value), dayOf(yesterday)];
  for (const day of props.day ? [props.day] : [todayDay, yesterdayDay]) {
    // the day of an activity at its place, like the days of the outing
    const list = activities.value.filter((activity) => dayOf(ownWallClock(activity.date)) === day);
    if (list.length) {
      return { activities: list, when: day === todayDay ? 'today' : day === yesterdayDay ? 'yesterday' : 'day' };
    }
  }
  return null;
});

const title = computed(() => {
  switch (shown.value?.when) {
    case 'today':
      return $gettext('Recorded today by your activity tracker');
    case 'yesterday':
      return $gettext('Recorded yesterday by your activity tracker');
    default:
      return $gettext('Recorded by your activity tracker on %{date}', {
        date: $dateUtils.toLocalizedString(ownWallClock(shown.value?.activities[0].date ?? ''), 'dddd D MMMM'),
      });
  }
});

// new lines push the form: no pick that soon after they appear
watch(
  () => String(shown.value?.activities.map((activity) => activity.id)),
  () => (shownAt = Date.now())
);

// back from the watch's app, the new activity is there
function onVisibilityChange() {
  if (document.visibilityState === 'visible' && loadingId.value === null) {
    void load();
  }
}
void load();
document.addEventListener('visibilitychange', onVisibilityChange);
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisibilityChange));

async function pick(activity: Activity) {
  if (loadingId.value !== null || Date.now() - shownAt < SETTLE_MS) {
    return;
  }
  loadingId.value = activity.id;
  try {
    const { data } = await trackingService.getActivityGeometry($user.id!, activity.id);
    if (!data?.coordinates?.length) {
      toast({ message: $gettext('This activity has no GPS trace.'), type: 'is-warning', position: 'center' });
      return;
    }
    emit('pick', { activity, geometry: data });
  } catch {
    toast({ message: $gettext('Geographical data could not be retrieved'), type: 'is-danger', position: 'center' });
  } finally {
    loadingId.value = null;
  }
}

// in kilometers and meters, as everywhere on the site
function figuresOf(activity: Activity) {
  const parts = [];
  if (activity.length) {
    const { value, unit } = formatLength(activity.length, $language.current);
    parts.push(`${value} ${unit}`);
  }
  if (activity.heightDiffUp) {
    parts.push(`+${formatNumber(activity.heightDiffUp, $language.current)} m`);
  }
  return parts.join(' · ');
}
</script>

<style scoped>
.trace-picker-hint {
  margin-bottom: 0.75rem;
  color: var(--c2c-grey);
  font-size: 0.9rem;
}

.trace-picker ul {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.trace-picker li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--c2c-grey-lighter);
  border-radius: 6px;

  &.is-picked {
    border-color: var(--c2c-primary);
  }

  .button {
    gap: 0.4em;
    margin-left: auto;
  }
}

.trace-picker-time {
  flex-shrink: 0;
  font-weight: 600;
}

.trace-picker-name {
  flex: 1;
  min-width: 6rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trace-picker-figures {
  flex-shrink: 0;
  color: var(--c2c-grey);
  font-size: 0.85rem;
}
</style>
