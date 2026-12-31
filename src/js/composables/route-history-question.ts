// The question asked to the author of a new outing, on its page (RouteHistoryCard.vue): the history of its route (who
// opened it, and when), which has none. When it is asked: route-questions.ts, for a route of some difficulty.
//
// The answer makes a version of the route, in one of its languages. Only this text is sent, with what the API asks for:
// the figures as they were just read (it refuses them when they changed meanwhile), and the waypoints. The other
// languages, the track and the other associations are left as they are.

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { Outing } from '@/js/apis/c2c/schemas';
import { useRouteQuestion } from '@/js/composables/route-questions';
import constants from '@/js/constants';
import common from '@/js/constants/common.json';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useUserStore } from '@/stores/user';

// ice climbing left out: most of its routes have no history, it would be asked too often
const ACTIVITIES = ['mountain_climbing', 'snow_ice_mixed', 'rock_climbing'];
const RATINGS: string[] = common.attributes.global_ratings;
const RATING_MIN = RATINGS.indexOf('AD');

type Route = C2cDocument & { global_rating?: string | null };
type Locale = { lang?: string; route_history?: string | null };

const localesOf = (route: Route) => (route.locales ?? []) as Locale[];
const historyOf = (locale: Locale) => locale.route_history?.trim() ?? '';

const deservesHistory = ({ activities, global_rating, protected: isProtected }: Route) =>
  !isProtected &&
  !!activities?.some((activity) => ACTIVITIES.includes(activity)) &&
  RATINGS.indexOf(global_rating ?? '') >= RATING_MIN;

/** What went wrong: someone else wrote it meanwhile, or it is not saved */
type Failure = 'written' | 'error';

/** `lang`: the language of the user, the one of the text when the route has it */
export function useRouteHistoryQuestion(outing: Outing, lang: string) {
  const user = useUserStore();
  const question = useRouteQuestion(outing, 'history');
  const { routeId, isAuthor, isSameRoute, allowed, rememberAnswered } = question;

  const isConcerned = computed(() => {
    const [listed] = (outing.associations?.routes ?? []) as Route[];
    return !!listed && deservesHistory(listed);
  });
  const asks = computed(() => allowed.value && isConcerned.value);

  const route = shallowRef<Route | null>(null);
  /** The language of the text: one of the route */
  const language = ref('');
  const text = ref('');
  const saving = ref(false);
  const done = ref(false);
  const failure = ref<Failure | null>(null);
  const closed = ref(false);

  // a text begun is kept, whatever is told on another device meanwhile
  const shown = computed(
    () =>
      done.value ||
      (route.value !== null &&
        !closed.value &&
        (asks.value || ((saving.value || text.value.trim() !== '') && isAuthor() && isSameRoute())))
  );

  let left = false;
  onScopeDispose(() => {
    left = true;
  });

  const readRoute = async () => (await (c2c.route as DocumentService).get(routeId!)).data as Route;

  // the Basque texts are frozen, but for the moderators (document-edition.ts)
  function languageOf(data: Route) {
    const langs = localesOf(data)
      .map((locale) => locale.lang!)
      .filter((one) => one !== 'eu' || user.isModerator);
    const own = c2c.getApiLang(lang);
    return langs.includes(own!) ? own : constants.langs.find((one) => langs.includes(one));
  }

  async function load() {
    const data = await readRoute();
    const found = languageOf(data);
    // merged into another one: no associations
    if (left || !asks.value || !data.associations || !deservesHistory(data) || !found) {
      return;
    }
    if (localesOf(data).some(historyOf)) {
      return;
    }
    language.value = found;
    route.value = data;
    question.rememberAsked();
  }

  // signed in, or the preferences read, after the page: asked then. A question less when the API does not answer
  let loaded = false;
  watch(
    asks,
    (now) => {
      if (now && !loaded) {
        loaded = true;
        load().catch(() => undefined);
      }
    },
    { immediate: true }
  );

  /** `comment`: the one of the version of the route */
  async function add(comment: string) {
    const history = text.value.trim();
    if (saving.value || !history || !isAuthor()) {
      return;
    }
    saving.value = true;
    failure.value = null;
    try {
      // as it is now, not as it was when the page opened
      const data = await readRoute();
      // signed out, or in as someone else, or another route meanwhile
      if (!isAuthor() || !isSameRoute()) {
        return;
      }
      const written = localesOf(data).map(historyOf).filter(Boolean);
      if (written.length) {
        // by the author too, when the answer to a first try was lost
        done.value = written.includes(history);
        failure.value = done.value ? null : 'written';
      } else {
        const locale = localesOf(data).find((one) => one.lang === language.value);
        const waypoints = data.associations?.waypoints;
        if (data.protected || !locale || !waypoints) {
          throw new Error('route protected, or merged');
        }
        const document = {
          ...data,
          document_id: routeId!,
          locales: [{ ...locale, route_history: history }],
          associations: { waypoints: waypoints.map(({ document_id }) => ({ document_id })) },
        };
        // as it is: a track is heavy, and is not changed
        delete document.geometry;
        await (c2c.route as DocumentService).save(document, comment);
        done.value = true;
      }
      // signed out meanwhile: the preferences are those of the visitors, or of another account
      if (isAuthor()) {
        rememberAnswered();
      }
    } catch {
      failure.value = 'error';
    } finally {
      saving.value = false;
    }
  }

  const close = (remember: () => void) => () => {
    closed.value = true;
    remember();
  };

  return {
    shown,
    route,
    language,
    text,
    saving,
    done,
    failure,
    add,
    /** No pause: another route may be asked about */
    doNotKnow: close(rememberAnswered),
    notNow: close(question.notNow),
    neverAgain: close(question.neverAgain),
  };
}
