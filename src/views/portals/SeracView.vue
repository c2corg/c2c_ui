<template>
  <div class="section serac-view">
    <html-header :title="$gettext('Incidents and accidents')" />

    <header class="box serac-header">
      <div class="serac-header-text">
        <div class="serac-title">
          <div>
            <h1 class="title is-2"><icon-xreport /> <span v-translate>SERAC</span></h1>
            <p class="subtitle is-4" v-translate>Let's make our feedbacks valuable</p>
          </div>
          <a class="serac-logo" href="https://www.petzl.com/fondation/fondation-petzl?language=fr">
            <picture>
              <source srcset="@/assets/img/yeti/logo-fondation-petzl.webp" type="image/webp" />
              <source srcset="@/assets/img/yeti/logo-fondation-petzl.avif" type="image/avif" />
              <img src="@/assets/img/yeti/logo-fondation-petzl.jpg" alt="Fondation Petzl" width="90" height="73" />
            </picture>
          </a>
        </div>
        <p v-translate>
          SERAC is a worldwide incidents and accidents database aiming at increasing safety in rock climbing and
          mountain sports.
        </p>
        <div class="buttons">
          <add-link document-type="xreport" class="button is-primary">
            <fa-icon icon="plus" />
            &nbsp;
            <span v-translate>Create a new report</span>
          </add-link>
          <router-link :to="{ name: 'article', params: { id: 697210 } }" class="button">
            <fa-icon icon="info" />
            &nbsp;
            <span v-translate>Know more about SERAC</span>
          </router-link>
        </div>
      </div>
      <!-- hidden on a phone, where lazy keeps it from being downloaded -->
      <img
        class="serac-header-photo"
        src="@/assets/img/backgrounds/cermygian-crevasse-800w.jpg"
        srcset="
          @/assets/img/backgrounds/cermygian-crevasse-800w.jpg   800w,
          @/assets/img/backgrounds/cermygian-crevasse-1024w.jpg 1024w,
          @/assets/img/backgrounds/cermygian-crevasse-1200w.jpg 1200w
        "
        sizes="(min-width: 1500px) 600px, 40vw"
        loading="lazy"
        alt=""
      />
    </header>

    <section class="box serac-reports">
      <h2 class="title is-3" v-translate>Latest reports</h2>
      <nav class="serac-activities" :aria-label="$gettext('activities')">
        <router-link
          v-for="eventActivity of eventActivities"
          :key="eventActivity"
          class="serac-activity"
          :to="{ name: 'xreports', query: { act: eventActivity } }"
        >
          <icon-event-activity :event-activity="eventActivity" />
          {{ $filters.uppercaseFirstLetter($gettext(eventActivity, 'event_activities')) }}
        </router-link>
      </nav>
      <loading-notification v-if="reportsPromise.error" :promise="reportsPromise" />
      <div v-else class="serac-cards">
        <template v-if="reports">
          <xreport-card v-for="report of reports.documents" :key="report.document_id" :document="report" />
        </template>
        <template v-else>
          <skeleton-card v-for="i of REPORTS_COUNT" :key="i" :image="false" />
        </template>
      </div>
      <hr />
      <p class="has-text-centered has-text-weight-bold">
        <router-link :to="{ name: 'xreports' }" v-translate>View xreports</router-link>
      </p>
    </section>

    <div class="columns">
      <div class="column">
        <section class="box serac-analyses">
          <h2 class="title is-3" v-translate>What the reports teach us</h2>
          <loading-notification :promise="summaryPromise" small />
          <ul v-if="analyses">
            <dashboard-article-link v-for="article of analyses" :key="article.document_id" :article="article" />
          </ul>
          <hr />
          <p class="has-text-centered has-text-weight-bold">
            <router-link :to="{ name: 'article', params: { id: ANALYSES_SUMMARY_ID } }" v-translate>
              See the analysis of the submitted stories
            </router-link>
          </p>
        </section>
      </div>

      <div class="column is-6-tablet is-4-desktop">
        <div class="box">
          <section class="serac-reason">
            <h2 class="title is-5" v-translate>Near-accidents are valuable</h2>
            <ul>
              <li v-translate>
                Near-accidents = delicate situation not leading to physical injury but could have lead to a much more
                serious event.
              </li>
              <li v-translate>These are positive experiences that reveal usefull risk-management skills.</li>
            </ul>
          </section>
          <section class="serac-reason">
            <h2 class="title is-5" v-translate>How is my testimony used ? How / why is it useful ?</h2>
            <ul>
              <li v-translate>Improve our understanding of risks</li>
              <li v-translate>Contribute to common knowledge</li>
              <li v-translate>Help research activities to define new prevention means</li>
            </ul>
          </section>
          <section class="serac-reason">
            <h2 class="title is-5" v-translate>Anonymity and confidentiality</h2>
            <ul>
              <li v-translate>You can choose to remain anonymous</li>
              <li v-translate>Personal data are confidential</li>
              <li v-translate>SERAC is built upon a kindness mindset. We thank you to improve it</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import DashboardArticleLink from './utils/DashboardArticleLink.vue';

import SkeletonCard from '@/components/cards/SkeletonCard.vue';
import XreportCard from '@/components/cards/XreportCard.vue';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import constants from '@/js/constants';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the most a wide screen shows in one row: the style hides those without room
const REPORTS_COUNT = 5;
const ANALYSES_COUNT = 8;
const SERAC_ARTICLE_ID = 697210;
// the article that lists the analyses: they are associated to it, so its editors choose what shows here
const ANALYSES_SUMMARY_ID = 1254260;

const eventActivities = constants.event_activities;

const reportsPromise = (c2c.xreport as DocumentService).getAll({ limit: REPORTS_COUNT, qa: 'draft,great' });
const reports = computed(() => reportsPromise.data);

const summaryPromise = (c2c.article as DocumentService).get(ANALYSES_SUMMARY_ID);

// the latest first; the presentation of SERAC is associated too, and linked in the header
const analyses = computed(() =>
  (summaryPromise.data as C2cDocument | null)?.associations?.articles
    ?.filter((article) => article.document_id !== SERAC_ARTICLE_ID)
    .sort((a, b) => Number(b.document_id) - Number(a.document_id))
    .slice(0, ANALYSES_COUNT)
);
</script>

<style scoped>
@import '@/assets/css/media.css';

.serac-view {
  box-sizing: border-box;
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
}

.serac-header {
  position: relative;
  display: flex;
  min-height: 230px;
  padding: 0;
  overflow: hidden;

  .title {
    margin-bottom: 0.5rem;
  }

  .subtitle {
    margin: 0 0 0.75rem;
  }

  .buttons {
    margin-top: 1rem;
  }
}

.serac-header-text {
  width: 60%;
  align-self: center;
  padding: 1.5rem;
}

.serac-header-photo {
  /* the text sets the height of the header, not the photo */
  position: absolute;
  inset: 0 0 0 auto;
  width: 40%;
  height: 100%;
  object-fit: cover;
}

.serac-activities {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.serac-activity {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--app-control-border);
  border-radius: 20px;
  color: var(--c2c-text);
  white-space: nowrap;

  &:hover {
    background: var(--c2c-hover-background);
  }
}

.serac-reports {
  container: serac-reports / inline-size;
}

/* one row of 3 to 5 reports, by the width of the box (3 without container queries, and in a column on a phone) */
.serac-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;

  > :nth-child(n + 4) {
    display: none;
  }
}

@container serac-reports (min-width: 1080px) {
  .serac-cards {
    grid-template-columns: repeat(4, minmax(0, 1fr));

    > :nth-child(4) {
      display: block;
    }
  }
}

@container serac-reports (min-width: 1350px) {
  .serac-cards {
    grid-template-columns: repeat(5, minmax(0, 1fr));

    > :nth-child(5) {
      display: block;
    }
  }
}

.serac-analyses li + li {
  border-top: 1px solid var(--app-border);
}

.serac-analyses :deep(.dashboard-link) {
  padding: 0.5rem 0;
}

.serac-reason {
  .title {
    margin-bottom: 0.5rem;
  }

  ul {
    padding-left: 1.2rem;
    list-style: disc;
  }

  & + & {
    margin-top: 1.25rem;
    padding-top: 1.25rem;
    border-top: 1px solid var(--app-border);
  }
}

.serac-title {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.75rem;

  .subtitle {
    margin-bottom: 0;
  }
}

/* the logo is a black picture on white: its background disappears once multiplied, or inverted then screened on the dark
   box (as in YetiView) */
.serac-logo {
  flex-shrink: 0;
  mix-blend-mode: multiply;
}

@media screen {
  html[data-theme='dark'] .serac-logo {
    mix-blend-mode: screen;

    img {
      filter: invert(1);
    }
  }
}

@media screen and (--c2c-mobile) {
  .serac-header {
    min-height: 0;
  }

  .serac-header-text {
    width: 100%;
    padding: 1rem;
  }

  .serac-header-photo {
    display: none;
  }

  .serac-cards {
    grid-template-columns: minmax(0, 1fr);
  }

  /* on a wide screen, they fill the height of the column beside */
  .serac-analyses li:nth-child(n + 6) {
    display: none;
  }

  /* one line that scrolls, up to the edges of the box: a cut filter shows there are more */
  .serac-activities {
    flex-wrap: nowrap;
    margin-inline: -1.25rem;
    padding-inline: 1.25rem;
    overflow-x: auto;
    scrollbar-width: none;
  }
}
</style>
