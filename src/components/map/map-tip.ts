// Whether the tip of a button of the map (MapTip.vue) was answered on this device, kept in its preferences
// (`<name>.preferences`): read again when the map is made (another tab, or another map of the same page, answered it
// meanwhile), shown until answered

import { ref } from 'vue';

import { getPreferences } from '@/js/vue-plugins/local-storage';

export function tipPreference(name: string) {
  const preferences = getPreferences(name);
  preferences.reload();
  const seen = ref(preferences.get<boolean>('seen', false));
  function dismiss() {
    seen.value = true;
    try {
      preferences.set('seen', true);
    } catch {
      // storage blocked: it shows again next visit, nothing worse
    }
  }
  return { seen, dismiss };
}
