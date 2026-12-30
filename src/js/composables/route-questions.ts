// The questions asked to the author of a new outing, on its page, to complete its route: its access
// (route-access-question.ts), else a photo (route-photo-question.ts), else its history (route-history-question.ts). When
// they may be asked, and what is remembered.
//
// Asked during the day after the creation, wherever the outing was published from (the form, a draft of the device), for
// an outing with a single route: with several, nothing tells which one it is about. One question per outing, each one
// once per route, none during the week after a "Not now", and never after "Do not ask me again" (kept on the account).

import { computed } from 'vue';

import type { Outing } from '@/js/apis/c2c/schemas';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';
import { useUserStore } from '@/stores/user';

const DAY_MS = 24 * 3600 * 1000;
/** How long after its creation an outing asks */
const ASKED_DURING_MS = DAY_MS;
/** No question after a "Not now" */
const PAUSE_MS = 7 * DAY_MS;
const ROUTES_MAX = 50;

const OFF = 'route_question.off';
const NOT_NOW = 'route_question.not_now';
const ASKED = {
  access: 'route_question.asked',
  photo: 'route_question.photo_asked',
  history: 'route_question.history_asked',
};
type Question = keyof typeof ASKED;
const QUESTIONS = Object.keys(ASKED) as Question[];
// the route, and the outing it was asked on, negative once answered. The route is negative when there was no answer to
// give on this outing: asked again on another one
type Asked = [route: number, outing: number];

export function useRouteQuestion(outing: Outing, question: Question) {
  const preferences = useSyncedPreferencesStore();
  const user = useUserStore();

  const singleRoute = () => {
    const routes = outing.associations?.routes ?? [];
    return routes.length === 1 ? routes[0].document_id! : null;
  };
  const routeId = singleRoute();
  // the associations of the outing are edited on its page
  const isSameRoute = () => routeId !== null && singleRoute() === routeId;

  const asked = (one: Question) => preferences.get<Asked[]>(ASKED[one]) ?? [];
  const wasAskedHere = (one: Question) => asked(one).some(([, on]) => Math.abs(on) === outing.document_id);
  const isOnlyOne = () => QUESTIONS.every((one) => one === question || !wasAskedHere(one));
  const isRecent = () => Date.now() - Date.parse(outing.author?.created_at ?? '') < ASKED_DURING_MS;
  const isAuthor = () => user.id !== null && user.id === outing.author?.user_id;

  const remember = (on: number, route = routeId!) =>
    preferences.set(
      ASKED[question],
      [...asked(question).filter(([id]) => Math.abs(id) !== routeId), [route, on] satisfies Asked].slice(-ROUTES_MAX)
    );
  const rememberAnswered = () => remember(-outing.document_id!);

  return {
    routeId,
    isAuthor,
    /** Whether the outing still has this route only */
    isSameRoute,
    // read again when the preferences of the account arrive: refused on another device meanwhile
    allowed: computed(
      () =>
        isSameRoute() &&
        isAuthor() &&
        isRecent() &&
        isOnlyOne() &&
        preferences.get<boolean>(OFF) !== true &&
        !(Date.now() - Date.parse(preferences.get<string>(NOT_NOW) ?? '') < PAUSE_MS) &&
        // asked on this outing and not answered: still there when the page is opened again
        !asked(question).some(([route, on]) =>
          route === routeId ? on !== outing.document_id : route === -routeId! && on === outing.document_id
        )
    ),
    /** Whether the question was asked on this outing, answered or not */
    wasAsked: () => wasAskedHere(question),
    rememberAsked: () => remember(outing.document_id!),
    rememberAnswered,
    /** No answer to give on this outing: no pause, and the route may be asked about on another one */
    rememberNoAnswer: () => remember(outing.document_id!, -routeId!),
    notNow() {
      rememberAnswered();
      preferences.set(NOT_NOW, new Date().toISOString());
    },
    neverAgain: () => preferences.set(OFF, true),
  };
}
