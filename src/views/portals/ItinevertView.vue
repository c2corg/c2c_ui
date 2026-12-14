<template>
  <div class="section itinevert-page">
    <html-header :title="$gettext('Itinévert')" />

    <header class="box itinevert-hero">
      <img class="itinevert-logo" src="@/assets/img/logo_itinévert_orange.svg" alt="Itinévert" />
      <div>
        <h1 class="title is-3">{{ $gettext('Itinévert: soft mobility, ready to go') }}</h1>
        <p class="subtitle is-5">
          {{
            $gettext('Find the mountain routes you can reach by public transport, from your town, on the day you want.')
          }}
        </p>
      </div>
    </header>

    <section class="box">
      <h2 class="title is-4">{{ $gettext('Where do you want to leave from?') }}</h2>
      <itinevert-landing-search />
    </section>

    <section class="box">
      <h2 class="title is-4">{{ $gettext('Soft mobility features of camptocamp') }}</h2>
      <div class="itinevert-features">
        <article v-for="feature of features" :key="feature.icon" class="itinevert-feature">
          <fa-icon :icon="feature.icon" class="itinevert-feature-icon" aria-hidden="true" />
          <div>
            <h3 class="title is-6">{{ feature.title }}</h3>
            <p>{{ feature.text }}</p>
            <router-link v-if="feature.to" :to="feature.to">{{ feature.link }}</router-link>
          </div>
        </article>
      </div>
    </section>

    <section class="box">
      <h2 class="title is-4">{{ $gettext('Partners') }}</h2>
      <ul class="itinevert-partners">
        <li v-for="partner of partners" :key="partner.name">
          <a :href="partner.url" target="_blank" rel="noopener">
            <img v-if="partner.logo" :src="partner.logo" :alt="partner.name" class="itinevert-partner-logo" />
            <span v-else>{{ partner.name }}</span>
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';

import ItinevertLandingSearch from '../../components/itinevert/ItinevertLandingSearch.vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { ITINEVERT_GUIDE_ARTICLE_ID, ITINEVERT_PARTNERS } from '@/js/itinevert-landing';

const { $gettext } = useGlobalProperties();

const partners = ITINEVERT_PARTNERS;

type Feature = { icon: string; title: string; text: string; link?: string; to?: RouteLocationRaw };

const features: Feature[] = [
  {
    icon: 'filter',
    title: $gettext('"Soft mobility" filter of the topoguide'),
    text: $gettext('Keep only the routes you can reach from your town without a car.'),
    link: $gettext('Search the routes'),
    to: { name: 'routes' },
  },
  {
    icon: 'bus',
    title: $gettext('"Public transport" filter of the topoguide'),
    text: $gettext('Keep only the routes with an access by public transport.'),
    link: $gettext('Routes accessible by public transport'),
    to: { name: 'routes', query: { rtp: 'true' } },
  },
  {
    icon: 'info-circle',
    title: $gettext('Access by public transport of the routes'),
    text: $gettext('The route pages tell how to get to the departure by public transport.'),
  },
  {
    icon: 'route',
    title: $gettext('Route planner'),
    text: $gettext('Compute the journey to the start of a route, from your address, on the day of your outing.'),
  },
  {
    icon: 'search',
    title: $gettext('Outings search'),
    text: $gettext('Filter the outings of the community made with soft mobility.'),
    link: $gettext('Outings with soft mobility'),
    to: { name: 'outings', query: { owpt: 'true' } },
  },
  {
    icon: 'book-open',
    title: $gettext('Community guide'),
    text: $gettext('A guide written and edited by the community to travel to the mountains with soft mobility.'),
    link: $gettext('Read the guide'),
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

.itinevert-features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: 1.5rem;
}

.itinevert-feature {
  display: flex;
  gap: 1rem;
}

.itinevert-feature-icon {
  flex-shrink: 0;
  margin-top: 0.25rem;
  font-size: 1.5rem;
  color: var(--c2c-primary);
  width: 2rem;
}

.itinevert-partners {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.5rem 2.5rem;
}

.itinevert-partner-logo {
  height: 4rem;
  width: auto;
}

@media screen and (--c2c-phone) {
  .itinevert-hero {
    flex-direction: column;
    text-align: center;
  }
}
</style>
