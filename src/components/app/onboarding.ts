// The welcome tour (OnboardingTour.vue): shown by itself once, replayed from the app settings. Once seen, it is not
// shown by itself again, on any device of a signed-in user (src/stores/synced-preferences.ts)
import { effectScope, ref, watch } from 'vue';

import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const DONE = 'onboarding.done';

export const onboardingVisible = ref(false);

// decided once per page load, at the first page
let offered = false;

// Shown by itself only at a launch on the home page: a link to a topo (search engine, forum, shared link) opens on the
// topo, not behind the tour
export function offerOnboarding(onHomePage: boolean) {
  if (offered) {
    return;
  }
  offered = true;
  const preferences = useSyncedPreferencesStore();
  if (onHomePage && !preferences.get<boolean>(DONE)) {
    onboardingVisible.value = true;
    // seen on another device, told at the sign in: closed here too. In a scope of its own: the tour may be unmounted
    // meanwhile (a wider screen), and shown again later
    const scope = effectScope(true);
    scope.run(() =>
      watch(
        () => preferences.get<boolean>(DONE),
        (done) => {
          if (done) {
            onboardingVisible.value = false;
            scope.stop();
          }
        }
      )
    );
  }
}

export function finishOnboarding() {
  // storage blocked: the tour shows again next time, nothing worse
  useSyncedPreferencesStore().set(DONE, true);
  onboardingVisible.value = false;
}

export function replayOnboarding() {
  onboardingVisible.value = true;
}
