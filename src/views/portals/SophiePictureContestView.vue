<template>
  <div class="section">
    <h1 class="title is-1 has-text-centered" v-translate>Sophie Picture Contest</h1>
    <!-- the introduction of the article of the contests, with its links: placeholders in the message, links here -->
    <p class="intro is-italic has-text-centered">
      <template
        v-for="(part, i) of messageParts(
          $gettext(
            '%{contests} are in memory of %{sophie}, who represents both all the friends who have died in the mountains (see also %{tribute}) and all those who keep Camptocamp alive.'
          )
        )"
        :key="i"
      >
        <router-link v-if="part.placeholder === 'contests'" :to="{ name: 'article', params: { id: 1204369 } }">{{
          $gettext('The Sophie Picture Contests')
        }}</router-link>
        <router-link v-else-if="part.placeholder === 'sophie'" :to="{ name: 'profile', params: { id: 8602 } }"
          >Sophie Gratalon</router-link
        >
        <router-link v-else-if="part.placeholder === 'tribute'" :to="{ name: 'article', params: { id: 136015 } }">{{
          $gettext('Tribute to the departed contributors')
        }}</router-link>
        <template v-else>{{ part.text }}</template>
      </template>
    </p>
    <!-- each year: a card with a winning picture, or a dashed one while there is no winner yet -->
    <nav class="year-cards">
      <router-link
        v-for="item of Object.values(years)"
        :key="item.year"
        :to="{ name: $route.name, params: { year: item.year } }"
        class="year-card"
        :class="{ 'is-active': year === item.year, 'is-pending': !item.winners?.length }"
      >
        <thumbnail
          v-if="item.winners?.length"
          :img="item.winners[0].image"
          size="SI"
          alt=""
          class="year-card-image"
          :style="item.coverZoom ? { '--cover-zoom': item.coverZoom } : undefined"
          loading="lazy"
        />
        <span v-else class="year-card-pending">
          <fa-icon icon="camera" />
          <span class="year-card-pending-label" v-translate>In progress</span>
        </span>
        <span class="year-card-year">{{ item.year }}</span>
      </router-link>
    </nav>
    <div v-if="winners">
      <div class="columns is-centered is-multiline">
        <div v-for="winner of winners" :key="`${winner.image.document_id}-${winner.category}`" class="column is-4">
          <div class="has-text-centered has-text-weight-bold title is-2">
            <fa-icon icon="star" class="star-icon" />
            {{ $gettext(winner.category, 'Sophie picture context') }}
          </div>
          <div class="has-text-centered">
            <document-link :document="{ ...winner.image, type: 'i' }">
              <thumbnail
                :img="winner.image"
                size="MI"
                :alt="
                  $documentUtils.getDocumentTitle({
                    ...winner.image,
                    title: winner.title ?? $gettext('No title'),
                    type: 'i',
                  })
                "
                class="winner-image"
                loading="lazy"
              />
            </document-link>
          </div>
          <div class="has-text-centered">
            <span class="is-italic"> {{ winner.title ?? $gettext('No title') }}, </span>
            <span>
              {{ winner.author }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <div v-if="year">
      <hr class="separator" />

      <h3 class="title is-2 has-text-centered">
        <span v-translate>Candidates</span>
        <span class="is-size-4" v-if="images" @click="sortByAssociationDate = !sortByAssociationDate">
          ({{ images.length }})
          <fa-icon icon="sort-amount-up" v-if="sortByAssociationDate" />
        </span>
      </h3>
      <div class="cards-container is-flex" v-if="images">
        <document-link
          v-for="image in images"
          :key="image.document_id"
          :document="image"
          :title="$documentUtils.getDocumentTitle(image)"
          class="card-image"
        >
          <thumbnail :img="image" size="MI" loading="lazy" :alt="$documentUtils.getDocumentTitle(image)" />
        </document-link>
      </div>
      <loading-notification v-else :promise="promise" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';

/** A translated message cut at its %{placeholders}, which the template replaces with links */
function messageParts(message: string): { text: string; placeholder?: string }[] {
  return message
    .split(/(%\{\w+\})/)
    .filter(Boolean)
    .map((text) => {
      const placeholder = /^%\{(\w+)\}$/.exec(text)?.[1];
      return placeholder ? { text, placeholder } : { text };
    });
}

type Image = { document_id: number; type?: string };
type Winner = { title?: string; author: string; image: Image; category: string };
/** CoverZoom: zooms the picture of the year card, to hide a frame drawn in the picture */
type Year = { year: number; documentId: number; winners?: Winner[]; coverZoom?: number };
type Association = {
  child_document: Image;
  parent_document: Image;
  is_creation: boolean;
  user: unknown;
  written_at: string;
};

// the categories, translated with this context: each one used below must be listed here, for the extraction
// $gettext('Action', 'Sophie picture context')
// $gettext('Action - prix du jury', 'Sophie picture context')
// $gettext('Action - prix du public', 'Sophie picture context')
// $gettext('Paysage', 'Sophie picture context')
// $gettext('Paysage - prix du jury et du public', 'Sophie picture context')
// $gettext('Topoguide', 'Sophie picture context')
// $gettext('Topoguide - prix du jury', 'Sophie picture context')
// $gettext('Topoguide - prix du public', 'Sophie picture context')
// $gettext('Faune / Flore / Inclassable', 'Sophie picture context')
// $gettext('Faune / Flore', 'Sophie picture context')
// $gettext('Mobilité douce', 'Sophie picture context')
// $gettext('Coup de coeur', 'Sophie picture context')
// $gettext('Prix du public', 'Sophie picture context')
// $gettext('Prix de la Meilleure Photo', 'Sophie picture context')
// $gettext('Prix de la Participation au Topoguide', 'Sophie picture context')
// $gettext('Prix Spécial du Jury', 'Sophie picture context')
const years: Record<number, Year> = {
  2009: {
    year: 2009,
    documentId: 187913,
    // the picture has a black frame and a caption in it
    coverZoom: 1.3,
    winners: [
      {
        title: 'Ombres et courbes sous la Pierra Menta (Beaufortain)',
        author: 'Astier.V',
        image: { document_id: 189178 },
        category: 'Prix du public',
      },
    ],
  },
  2010: {
    year: 2010,
    documentId: 237549,
    winners: [
      {
        title: 'Halo lunaire en Islande',
        author: 'Olivier Bidot',
        image: { document_id: 240490 },
        category: 'Prix de la Meilleure Photo',
      },
      {
        title: "Le Pas de l'Oeille à la dent de Crolles",
        author: 'Martin Gerbaux',
        image: { document_id: 198978 },
        category: 'Prix de la Participation au Topoguide',
      },
      {
        title: 'Piz Roseg',
        author: 'Nico',
        image: { document_id: 241044 },
        category: 'Prix Spécial du Jury',
      },
    ],
  },
  2011: {
    year: 2011,
    documentId: 300413,
    winners: [
      {
        title: "Cervin, Obergabelhorn, Dent d'Hérens",
        author: 'BertrandSemelet',
        image: { document_id: 300594 },
        category: 'Paysage',
      },
      {
        title: 'En haut du Trident',
        author: 'Vp2L',
        image: { document_id: 301481 },
        category: 'Action',
      },
    ],
  },
  2012: {
    year: 2012,
    documentId: 374949,
    winners: [
      {
        title: 'Kandersteg/ Namenlos',
        author: 'altii',
        image: { document_id: 376859 },
        category: 'Action',
      },
      {
        title: 'Oisans, le troupeau se rassemble en fin de journée',
        author: 'clec',
        image: { document_id: 377637 },
        category: 'Paysage',
      },
      {
        title: 'Ambiance brumeuse et gazeuse dans « Etat de Choc »…',
        author: ' Guillaume Pellissier',
        image: { document_id: 379748 },
        category: 'Topoguide',
      },
    ],
  },
  2013: {
    year: 2013,
    documentId: 465897,
    winners: [
      {
        title: 'Lumières naturelles à deux spatules du stratus',
        author: 'Rem',
        image: { document_id: 470596 },
        category: 'Prix du public',
      },
      {
        title: 'Arrivée au sommet du Gletschhorn (région Furka, Suisse)',
        author: 'florence christe',
        image: { document_id: 466096 },
        category: 'Action',
      },
      {
        title: 'Hauts plateaux',
        author: 'riv018',
        image: { document_id: 466017 },
        category: 'Paysage',
      },
    ],
  },
  2014: {
    year: 2014,
    documentId: 555996,
    winners: [
      {
        title: 'Vallee Blanche',
        author: 'Dorota',
        image: { document_id: 565423 },
        category: 'Prix du public',
      },
      {
        title: 'Escalade historique dans les Calanques : Le bidule.',
        author: 'Mickaël Souveton',
        image: { document_id: 565791 },
        category: 'Action',
      },
      {
        title: 'Aiguilles de Chamonix',
        author: 'mat robin',
        image: { document_id: 562741 },
        category: 'Paysage',
      },
    ],
  },
  2015: {
    year: 2015,
    documentId: 673796,
    winners: [
      {
        title: 'Jolie ambiance goulotte pour L3 de Répulsion dans le vallon du Diable',
        author: 'JBT',
        image: { document_id: 678170 },
        category: 'Action',
      },
      {
        title: 'Soleil levant sur la Laguna Verde - Licancabur',
        author: 'florian-74',
        image: { document_id: 679321 },
        category: 'Paysage',
      },
      {
        title: 'Rappel dans la face sud',
        author: 'Plov',
        image: { document_id: 571440 },
        category: 'Topoguide',
      },
    ],
  },
  2016: {
    year: 2016,
    documentId: 809627,
    winners: [
      {
        title: 'Indian Creek, Supercrack',
        author: 'velentin_chapuis',
        image: { document_id: 815886 },
        category: 'Action',
      },
      {
        title: 'Le paradis à 2 pas de la maison',
        author: 'PLN',
        image: { document_id: 811590 },
        category: 'Paysage',
      },
      {
        title: 'Extasyée',
        author: 'Flop73',
        image: { document_id: 812177 },
        category: 'Paysage',
      },
    ],
  },
  2017: {
    year: 2017,
    documentId: 937458,
    winners: [
      {
        title: 'Vivian Bruchez dans le dernier rappel plein gaz de la Dent du Géant au coucher de soleil',
        author: 'Alex Buisse',
        image: { document_id: 939216 },
        category: 'Action',
      },
      {
        title: 'Lever du jour sur la Grande Casse',
        author: 'Jérôme Dauvergne',
        image: { document_id: 939735 },
        category: 'Paysage',
      },
    ],
  },
  2018: {
    year: 2018,
    documentId: 1058594,
    winners: [
      {
        title: 'Flo dans Juvsoyla à Rjukan - Norvège',
        author: 'Valentin Chapuis',
        image: { document_id: 1060425 },
        category: 'Action',
      },
      {
        title: 'Au sommet du Helvetestinden, Lofoten',
        author: 'Alex Buisse',
        image: { document_id: 1060227 },
        category: 'Coup de coeur',
      },
    ],
  },
  2019: {
    year: 2019,
    documentId: 1154231,
    winners: [
      { title: 'The boy and the beast', author: 'Xav Le Fauve', image: { document_id: 1160645 }, category: 'Action' },
      {
        title: 'Aux aurores sur la Cresta Signal',
        author: 'Nicola Beltraminelli',
        image: { document_id: 1160247 },
        category: 'Paysage',
      },
      { title: 'Lavaredo', author: 'sambuco', image: { document_id: 1159569 }, category: 'Topoguide' },
    ],
  },
  2020: {
    year: 2020,
    documentId: 1251594,
    winners: [
      {
        title: 'Pic de Bure, vallon Froid',
        author: 'ThierryC',
        image: { document_id: 1253196 },
        category: 'Action - prix du jury',
      },
      {
        title: 'Arpelistock',
        author: 'jvallet',
        image: { document_id: 1253534 },
        category: 'Paysage - prix du jury et du public',
      },
      {
        title: 'Arête de la table de Roc',
        author: 'gula',
        image: { document_id: 1258595 },
        category: 'Topoguide - prix du jury',
      },
      {
        title: 'Tempête sous Roche Château',
        author: 'DominicL',
        image: { document_id: 1257660 },
        category: 'Action - prix du public',
      },
      {
        title: 'Secours au crépuscule au Grépon',
        author: 'Rob.Bonnet',
        image: { document_id: 1257385 },
        category: 'Topoguide - prix du public',
      },
    ],
  },
  2021: {
    year: 2021,
    documentId: 1350370,
    winners: [
      {
        title: "Rappel à la Tour d'Aï",
        author: 'MartinSteffen',
        image: { document_id: 1359740 },
        category: 'Action',
      },
      {
        title: 'Arche galactique sur Ordesa',
        author: 'florian-74',
        image: { document_id: 1362020 },
        category: 'Paysage',
      },
      {
        title: 'Une Chouette de tengmalm à 11h00 du matin… Normal…',
        author: 'LouisB',
        image: { document_id: 1354989 },
        category: 'Faune / Flore / Inclassable',
      },
      {
        title: 'Tafoni Frenzy',
        author: 'Xavier Fauvergue',
        image: { document_id: 1355704 },
        category: 'Topoguide',
      },
      {
        title: 'Que la lumière soit! (dent blanche, 13 sept 2021)',
        author: 'vincent71',
        image: { document_id: 1356886 },
        category: 'Prix du public',
      },
    ],
  },
  2022: {
    year: 2022,
    documentId: 1463470,
    winners: [
      {
        title: 'Lyskamm - le Mangeur d’Hommes',
        author: 'Apoutsiak',
        image: { document_id: 1467500 },
        category: 'Action',
      },
      {
        author: 'petitefleur',
        image: { document_id: 1476284 },
        category: 'Paysage',
      },
      {
        title: 'Face à face',
        author: 'Blf',
        image: { document_id: 1476650 },
        category: 'Faune / Flore / Inclassable',
      },
      {
        title: 'Levé de soleil au Morgenhorn',
        author: 'Plov',
        image: { document_id: 1438319 },
        category: 'Topoguide',
      },
      {
        title: 'Lumière',
        author: 'Jerome01',
        image: { document_id: 1475788 },
        category: 'Coup de coeur',
      },
      {
        title: 'Peu d’audace à l’Androsace',
        author: 'SEBonhomme_de_neige',
        image: { document_id: 1476379 },
        category: 'Prix du public',
      },
      {
        title: 'Lyskamm - le Mangeur d’Hommes',
        author: 'Apoutsiak',
        image: { document_id: 1467500 },
        category: 'Prix du public',
      },
    ],
  },
  2023: {
    year: 2023,
    documentId: 1575347,
    winners: [
      {
        title: "Epée d'Entrèves",
        author: 'Roland-V',
        image: { document_id: 1588823 },
        category: 'Action',
      },
      {
        title: 'Paysage',
        author: 'Thomas Henninger',
        image: { document_id: 1586984 },
        category: 'Paysage',
      },
      {
        title: 'Silhouette',
        author: 'Bruno Le Feuvre',
        image: { document_id: 1588572 },
        category: 'Faune / Flore / Inclassable',
      },
      {
        title: 'Le Chablais, depuis le Jura',
        author: 'Sylvain Chapeland',
        image: { document_id: 1589244 },
        category: 'Topoguide',
      },
      {
        title: "Epée d'Entrèves",
        author: 'Roland-V',
        image: { document_id: 1588823 },
        category: 'Prix du public',
      },
    ],
  },
  2024: {
    year: 2024,
    documentId: 1590020,
    winners: [
      {
        title: 'La faucheuse des neiges',
        author: 'xlpgn',
        image: { document_id: 1695200 },
        category: 'Action',
      },
      {
        title: 'Toute la voie Lactée dans le Trou de la Mouche',
        author: 'Julien Metais',
        image: { document_id: 1699110 },
        category: 'Paysage',
      },
      {
        title: 'La fuite en avant',
        author: 'Thomas Henninger',
        image: { document_id: 1699394 },
        category: 'Faune / Flore / Inclassable',
      },
      {
        title: 'Rocher de l’Armet fantomatique, notre presque Cervin',
        author: 'Thierry Clavel',
        image: { document_id: 1693933 },
        category: 'Topoguide',
      },
      {
        title: 'ça gaz dans le piller sommital (L26)',
        author: 'Loic Blondeau',
        image: { document_id: 1675966 },
        category: 'Prix du public',
      },
    ],
  },
  2025: {
    year: 2025,
    documentId: 1809682,
    winners: [
      {
        title: "Rappel de l'Ermite",
        author: 'Emilien Hugon',
        image: { document_id: 1820998 },
        category: 'Action',
      },
      {
        title: 'Lac, mer de nuage, coucher de soleil',
        author: 'Gweilus',
        image: { document_id: 1828515 },
        category: 'Paysage',
      },
      {
        title: 'Entre les ombres',
        author: 'Nizon',
        image: { document_id: 1824474 },
        category: 'Faune / Flore / Inclassable',
      },
      {
        title: 'Ombres Suisses',
        author: 'gilles74',
        image: { document_id: 1703979 },
        category: 'Topoguide',
      },
      {
        title: 'Ailefroide',
        author: 'Nizon',
        image: { document_id: 1824475 },
        category: 'Prix du public',
      },
    ],
  },
  2026: {
    year: 2026,
    documentId: 1949947,
    winners: [
      {
        title: 'Sur le Fil',
        author: 'gizotso',
        image: { document_id: 1962919 },
        category: 'Action',
      },
      {
        title: "L'orage gronde",
        author: 'Zorglub',
        image: { document_id: 1961869 },
        category: 'Paysage',
      },
      {
        title: 'Monsieur long nez (tour du Viso)',
        author: 'absent',
        image: { document_id: 1961803 },
        category: 'Faune / Flore',
      },
      {
        title: 'En route vers le Chourum Olympique',
        author: 'AdrieD',
        image: { document_id: 1961372 },
        category: 'Mobilité douce',
      },
      {
        title: 'Vous avez dit un peu de gaz ?',
        author: 'Emile_Prl',
        image: { document_id: 1951236 },
        category: 'Prix du public',
      },
    ],
  },
};

const route = useRoute();

const promise = ref<ApiData | null>(null);
const images = ref<Image[] | null>(null);
const sortByAssociationDate = ref(true);

let associations: Association[] = [];
// a new load (other year or sort) makes the answers of the previous one obsolete
let loadCount = 0;

/*
 * properties that are deducted from URL
 */
const year = computed(() => (route.params.year ? parseInt(route.params.year as string, 10) : null));
const documentId = computed(() => (year.value ? years[year.value].documentId : null));
const winners = computed(() => (year.value ? years[year.value].winners : null));

watch(() => route.fullPath, onLoad, { immediate: true });
watch(sortByAssociationDate, onLoad);

function onLoad() {
  images.value = null;
  const load = ++loadCount;

  // without a year, nothing to load: the history of every association would be read
  if (!documentId.value) {
    return;
  }

  if (sortByAssociationDate.value) {
    associations = [];
    loadBatch(0, load);
  } else {
    promise.value = (c2c.article as DocumentService).get(documentId.value).then((response) => {
      if (load === loadCount) {
        images.value = (response.data as unknown as { associations: { images: Image[] } }).associations.images;
      }
    });
  }
}

function loadBatch(offset: number, load: number) {
  promise.value = c2c.association
    .getHistory({ documentId: documentId.value!, offset })
    .then((response) => onLoadBatch(response.data.associations, offset, load));
}

function onLoadBatch(batch: Association[], offset: number, load: number) {
  if (load !== loadCount) {
    return;
  }

  associations = associations.concat(batch);

  if (batch.length !== 0) {
    loadBatch(offset + 50, load);
  } else {
    const contributionsById: Record<number, { image: Image; is_creation: boolean; user: unknown; written_at: string }> =
      {};

    associations.reverse().forEach((association) => {
      let image = null;

      if (association.child_document.type === 'i') {
        image = association.child_document;
      } else if (association.parent_document.type === 'i') {
        image = association.parent_document;
      } else {
        return;
      }

      contributionsById[image.document_id] = {
        image,
        is_creation: association.is_creation,
        user: association.user,
        written_at: association.written_at,
      };
    });

    const contributions = Object.values(contributionsById)
      .filter((contribution) => contribution.is_creation)
      .sort((a, b) => {
        return a.written_at === b.written_at ? 0 : a.written_at > b.written_at ? 1 : -1;
      });

    images.value = contributions.map((c) => c.image);
  }
}
</script>

<style scoped>
@import '@/assets/css/media.css';

.year-cards {
  display: grid;
  /* 4 columns on phones, 2 rows of 9 cards on desktops */
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 8px;
  max-width: 1000px;
  margin: 0 auto 1.5rem;
}
@media screen and (--c2c-min-tablet) {
  .year-cards {
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  }
}
.year-card {
  position: relative;
  display: block;
  aspect-ratio: 4 / 3;
  border-radius: var(--c2c-radius);
  overflow: hidden;
  background: var(--c2c-grey-lighter);
  box-shadow: 0 0 0 1px var(--c2c-grey-lighter);
  transition:
    box-shadow 0.15s,
    transform 0.15s;
  :deep(picture),
  :deep(img) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  :deep(img) {
    transform: scale(var(--cover-zoom, 1));
  }
  &:hover {
    transform: translateY(-2px);
  }
  &.is-active {
    box-shadow: 0 0 0 3px var(--c2c-primary);
  }
}
.year-card-year {
  position: absolute;
  inset: auto 0 0;
  padding: 14px 6px 4px;
  color: white;
  font-weight: bold;
  font-size: var(--c2c-size-5);
  text-align: center;
  background: linear-gradient(transparent, rgb(0 0 0 / 70%));
}
.year-card.is-pending {
  background: transparent;
  box-shadow: none;
  border: 2px dashed var(--c2c-grey-light);
  /* the icon, the label and the year one under the other, whatever the size of the card: no year over the label */
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  .year-card-year {
    position: static;
    padding: 0;
    color: var(--c2c-text);
    background: none;
    line-height: 1.2;
  }
  &.is-active {
    border-color: var(--c2c-primary);
  }
}
.year-card-pending {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.2;
  color: var(--c2c-grey);
  font-size: var(--c2c-size-4);
}
.year-card-pending-label {
  font-size: var(--c2c-size-7);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.intro {
  max-width: 50rem;
  margin: 0 auto 1.5rem;
}
.separator {
  background-color: var(--c2c-color-base-c2c-lighter);
}
.star-icon {
  color: var(--c2c-yellow);
}
.winner-image {
  height: 250px;
}

.cards-container {
  flex-flow: wrap row;
  justify-content: space-between;

  .card-image {
    transition: 0.2s;
    margin-bottom: 5px;
    padding-left: 5px;
    padding-right: 5px;
    min-width: 200px;
    text-align: center !important;
  }
}
</style>
