<template>
  <div class="section itinevert-page">
    <html-header :title="$gettext('Itinévert')" />

    <header class="box itinevert-hero">
      <img class="itinevert-logo" src="@/assets/img/logo_itinévert_orange.svg" alt="Itinévert" />
      <div>
        <h1 class="title is-3">{{ $gettext('Itinévert: soft mobility, ready to go') }}</h1>
        <p class="subtitle is-5">{{ $gettext('Routes you can reach by public transport from your home.') }}</p>
      </div>
    </header>

    <section class="box">
      <itinevert-landing-search />
    </section>

    <section class="itinevert-section">
      <h2 class="title is-4">{{ $gettext('Ideas from your town') }}</h2>
      <ul class="itinevert-cities">
        <li v-for="city of cities" :key="city.slug">
          <router-link :to="{ name: 'itinevert-city', params: { city: city.slug } }" class="itinevert-city-link">
            {{ city.name }}
          </router-link>
        </li>
      </ul>
    </section>

    <section class="itinevert-section">
      <h2 class="title is-4">{{ $gettext('On Camptocamp, you can') }}</h2>
      <div class="itinevert-features">
        <article v-for="feature of features" :key="feature.icon" class="box itinevert-feature">
          <fa-icon :icon="feature.icon" class="itinevert-feature-icon" aria-hidden="true" />
          <h3 class="title is-5">{{ feature.title }}</h3>
          <p>{{ feature.text }}</p>
          <router-link :to="feature.to" class="itinevert-feature-link">{{ feature.link }}</router-link>
        </article>
      </div>
    </section>

    <section class="itinevert-section">
      <div class="itinevert-section-header">
        <h2 class="title is-4">{{ $gettext('They went there without a car') }}</h2>
        <router-link :to="{ name: 'outings', query: { owpt: 'true' } }">
          {{ $gettext('All the outings with soft mobility') }}
        </router-link>
      </div>
      <loading-notification :promise="outingsPromise" />
      <div v-if="outings.length" class="itinevert-outings">
        <document-card v-for="outing of outings" :key="outing.document_id" :document="outing" />
      </div>
    </section>

    <section class="itinevert-section">
      <div class="itinevert-section-header">
        <h2 class="title is-4">{{ $gettext('Recent trips with soft mobility') }}</h2>
        <router-link :to="{ name: 'outings', query: tripsQuery }">
          {{ $gettext('All the trips with soft mobility') }}
        </router-link>
      </div>
      <p class="itinevert-section-subtitle">
        {{ $gettext('Outings of several days without a car: from a base, or as a traverse from station to station.') }}
      </p>
      <loading-notification :promise="tripsPromise" />
      <div v-if="trips.length" class="itinevert-outings itinevert-trips">
        <document-card v-for="trip of trips" :key="trip.document_id" :document="trip" />
      </div>
    </section>

    <section class="box itinevert-events">
      <h2 class="title is-4">{{ $gettext('Soft mobility events') }}</h2>
      <div class="itinevert-events-grid">
        <article class="itinevert-challenge">
          <h3 class="title is-5">{{ challenge.name }} {{ challenge.season }}</h3>
          <p>
            {{
              $gettext(
                'Organised by the FFCAM and the FFME, Camptocamp being a partner: after each outing with soft mobility, earn points for your club or association, until %{date}. Entering the outing on Camptocamp earns more points.',
                { date: challengeEnd }
              )
            }}
          </p>
          <p class="buttons">
            <a :href="challenge.url" target="_blank" rel="noopener" class="button is-primary">
              {{ $gettext('Take part') }}
            </a>
            <a :href="challengeTopicUrl" class="button">{{ $gettext('Read the announcement') }}</a>
          </p>
        </article>
        <div class="itinevert-meetings">
          <h3 class="title is-5">{{ $gettext('Next meetings') }}</h3>
          <ul v-if="events.length" class="itinevert-meetings-list">
            <li v-for="event of events" :key="event.id">
              <a :href="forum.topicUrl(event)">{{ event.title }}</a>
              <span class="itinevert-meetings-date">{{ formatDay(event.created_at) }}</span>
            </li>
          </ul>
          <p v-else class="itinevert-meetings-none">
            {{ $gettext('No event announced on the forum at the moment.') }}
          </p>
          <router-link :to="{ name: 'article', params: { id: portalArticleId } }">
            {{ $gettext('Ideas of outings without a car by town, massif and line') }}
          </router-link>
        </div>
      </div>
    </section>

    <section class="box itinevert-guide">
      <div class="itinevert-guide-text">
        <h2 class="title is-4">{{ $gettext('Prepare your outing without a car') }}</h2>
        <p class="itinevert-guide-subtitle">
          {{ $gettext('A guide written by the community, in the wiki of Camptocamp.') }}
        </p>
        <ul>
          <li>{{ $gettext('Choose the direction of the loop according to the timetables of the way back') }}</li>
          <li>{{ $gettext('Enjoy the traverses: no need to go back to the car') }}</li>
          <li>{{ $gettext('Keep a margin before the last departure') }}</li>
          <li>{{ $gettext('The last kilometre: seasonal buses, on-demand transport') }}</li>
        </ul>
      </div>
      <div class="itinevert-guide-actions">
        <router-link :to="{ name: 'article', params: { id: guideArticleId } }" class="button is-primary">
          {{ $gettext('Read the guide') }}
        </router-link>
        <router-link
          :to="{ name: 'article-edit', params: { id: guideArticleId, lang: $language.current } }"
          class="button"
        >
          <fa-icon icon="edit" aria-hidden="true" />
          <span>{{ $gettext('Complete the guide') }}</span>
        </router-link>
      </div>
    </section>

    <section class="itinevert-section">
      <h2 class="title is-5">{{ $gettext('Partners') }}</h2>
      <ul class="itinevert-partners">
        <li v-for="partner of partners" :key="partner.name">
          <a :href="partner.url" target="_blank" rel="noopener" class="itinevert-partner">
            <img :src="partner.logo" :alt="partner.name" class="itinevert-partner-logo" />
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import ItinevertLandingSearch from '../../components/itinevert/ItinevertLandingSearch.vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import forum, { type TaggedTopic } from '@/js/apis/forum';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { ITINEVERT_CITIES } from '@/js/itinevert-cities';
import {
  ITINEVERT_CHALLENGE,
  ITINEVERT_EVENTS_COUNT,
  ITINEVERT_EVENTS_TAG,
  ITINEVERT_EXAMPLE_ROUTE_ID,
  ITINEVERT_GUIDE_ARTICLE_ID,
  ITINEVERT_PARTNERS,
  ITINEVERT_PORTAL_ARTICLE_ID,
  ITINEVERT_TRIP_MIN_DAYS,
  outingDays,
} from '@/js/itinevert-landing';

const { $gettext, $language } = useGlobalProperties();

const partners = ITINEVERT_PARTNERS;
const cities = ITINEVERT_CITIES;
const guideArticleId = ITINEVERT_GUIDE_ARTICLE_ID;

// the latest outings made with soft mobility
const outingsPromise = (c2c.outing as DocumentService).getAll({ owpt: 'true', limit: 3 });
const outings = computed(() => outingsPromise.data?.documents ?? []);

// the latest trips (outings of several days) with soft mobility: `odays` filters them in the API, they are checked
// here too, for an API without that filter
const TRIPS = 3;
const tripsQuery = { owpt: 'true', odays: String(ITINEVERT_TRIP_MIN_DAYS) };
const tripsPromise = (c2c.outing as DocumentService).getAll({ ...tripsQuery, limit: 30 });
const trips = computed(() => {
  const shown = new Set(outings.value.map((outing) => outing.document_id));
  return (tripsPromise.data?.documents ?? [])
    .filter((outing) => outingDays(outing) >= ITINEVERT_TRIP_MIN_DAYS && !shown.has(outing.document_id))
    .slice(0, TRIPS);
});

// the events: the challenge of the season, and the latest topics of the forum with the tag of the soft mobility
const challenge = ITINEVERT_CHALLENGE;
const challengeTopicUrl = forum.topicUrl({ id: challenge.forumTopicId, slug: '-' });
const portalArticleId = ITINEVERT_PORTAL_ARTICLE_ID;
const events = shallowRef<TaggedTopic[]>([]);

function formatDay(day: string): string {
  return new Date(day.length === 10 ? `${day}T12:00:00Z` : day).toLocaleDateString($language.current ?? undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

const challengeEnd = formatDay(challenge.end);

onMounted(() => {
  forum
    .getTaggedTopics(ITINEVERT_EVENTS_TAG)
    .then((topics) => (events.value = topics.slice(0, ITINEVERT_EVENTS_COUNT)))
    // the forum away: the challenge and the portal stay
    .catch(() => (events.value = []));
});

type Feature = { icon: string; title: string; text: string; link: string; to: RouteLocationRaw };

const features: Feature[] = [
  {
    icon: 'compass',
    title: $gettext('Filter the routes'),
    text: $gettext(
      'In the Topoguide, with the filter "Accessible by public transport", or by searching the routes from your home.'
    ),
    link: $gettext('Open the topoguide'),
    to: { name: 'routes', query: { rtp: 'true' } },
  },
  {
    icon: 'route',
    title: $gettext('Compute your journey'),
    text: $gettext(
      'On the page of a route: the accessibility box, the stops nearby and the computation of the journey from your home.'
    ),
    link: $gettext('See an example of route page'),
    to: { name: 'route', params: { id: ITINEVERT_EXAMPLE_ROUTE_ID } },
  },
  {
    icon: 'sun',
    title: $gettext('Find outings without a car'),
    text: $gettext(
      'With the filter "Outing with soft mobility", for ideas of outings by public transport, by bike, on foot or otherwise!'
    ),
    link: $gettext('See these outings'),
    to: { name: 'outings', query: { owpt: 'true' } },
  },
  {
    icon: 'newspaper',
    title: $gettext('Contribute to the wiki'),
    text: $gettext(
      'Fill in the public transport of the access points and tick "soft mobility" in your outings: every addition improves the search.'
    ),
    link: $gettext('How to contribute'),
    to: { name: 'article', params: { id: ITINEVERT_GUIDE_ARTICLE_ID } },
  },
];
</script>

<style scoped>
@import '@/assets/css/media.css';

.itinevert-hero {
  display: flex;
  align-items: center;
  gap: 1.5rem;
}

.itinevert-logo {
  width: 8rem;
  flex-shrink: 0;
}

.itinevert-section {
  margin: 1.5rem 0;
}

.itinevert-section-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
  margin-bottom: 0.75rem;

  .title {
    margin-bottom: 0;
  }
}

.itinevert-cities {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.itinevert-city-link {
  display: inline-flex;
  align-items: center;
  min-height: 2.25em;
  padding: 0 0.9em;
  border-radius: 290486px;
  background: var(--c2c-white-ter);
}

.itinevert-features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: 1rem;
}

.itinevert-feature {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 0;

  .title {
    margin-bottom: 0;
  }
}

.itinevert-feature-icon {
  font-size: 1.6rem;
  color: var(--c2c-secondary);
}

.itinevert-feature-link {
  margin-top: auto;
  font-weight: 600;
}

.itinevert-outings {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 1rem;
}

.itinevert-section-subtitle {
  margin-bottom: 1rem;
  color: var(--c2c-grey-dark);
}

.itinevert-events-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 1.5rem;
}

.itinevert-meetings-list {
  margin-bottom: 1rem;
}

.itinevert-meetings-list li {
  margin-bottom: 0.5rem;
}

.itinevert-meetings-date,
.itinevert-meetings-none {
  margin-left: 0.5rem;
  color: var(--c2c-grey-dark);
}

.itinevert-meetings-none {
  margin-left: 0;
  margin-bottom: 1rem;
}

.itinevert-guide {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
}

.itinevert-guide-text {
  flex: 1 1 24rem;

  ul {
    list-style: disc;
    padding-left: 1.25rem;
    line-height: 1.8;
  }
}

.itinevert-guide-subtitle {
  color: var(--c2c-grey-dark);
  margin-bottom: 0.5rem;
}

.itinevert-guide-actions {
  flex: 0 1 15rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.6rem;
}

.itinevert-partners {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
}

.itinevert-partner {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 11rem;
  height: 5.5rem;
  padding: 0.5rem;
  background: var(--c2c-white);
  border-radius: 4px;
}

.itinevert-partner-logo {
  max-width: 100%;
  max-height: 100%;
}

@media screen and (--c2c-phone) {
  .itinevert-hero {
    flex-direction: column;
    text-align: center;
  }
}
</style>
