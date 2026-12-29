// The question asked to the author of a new outing, on its page (RoutePhotoCard.vue): which of their photos shows the
// best its route, which has none? When it is asked: route-questions.ts. The photos are added once the outing is
// created, on its page: the question comes with the first one.
//
// Adding the photo saves nothing of the route, and makes no version of it. The photo is given the licence of the route
// unless its author keeps the one it has: only a moderator can go back.

import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { Outing } from '@/js/apis/c2c/schemas';
import { isDoneAlready } from '@/js/composables/access-suggestions';
import { useRouteQuestion } from '@/js/composables/route-questions';
import { saveImageOnly } from '@/js/image-title';
import type { Image } from '@/js/image-urls';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useUserStore } from '@/stores/user';

export type Licence = 'collaborative' | 'personal';
export type Photo = Image & { image_type?: string | null; locales?: { title?: string | null }[] };

/** What went wrong: the photo is of someone else, it is not on the route, or it is, with its former licence */
type Failure = 'not_yours' | 'photo' | 'licence';

export function useRoutePhotoQuestion(outing: Outing) {
  const user = useUserStore();
  const { routeId, isAuthor, allowed, wasAskedHere, rememberAsked, rememberAnswered, notNow, neverAgain } =
    useRouteQuestion(outing, 'photo');

  // added by another participant: their author is only in the image, read when it is chosen
  const notYours = reactive(new Set<number>());
  const photos = computed(() =>
    ((outing.associations?.images ?? []) as Photo[]).filter(
      (photo) => photo.image_type !== 'copyright' && !notYours.has(photo.document_id)
    )
  );
  const asks = computed(() => allowed.value && photos.value.length > 0 && !wasAskedHere('access'));

  const route = shallowRef<C2cDocument | null>(null);
  const chosen = ref<number | null>(null);
  const photo = computed(() => photos.value.find((one) => one.document_id === chosen.value) ?? null);
  const licence = ref<Licence>('collaborative');
  const saving = ref(false);
  /** On the route, its licence maybe not saved yet: no other photo is added then */
  const placed = ref(false);
  const done = ref(false);
  const failure = ref<Failure | null>(null);

  const shown = computed(
    () => done.value || (route.value !== null && (asks.value || ((saving.value || placed.value) && isAuthor())))
  );

  let left = false;
  onScopeDispose(() => {
    left = true;
  });

  async function load() {
    const data = (await (c2c.route as DocumentService).get(routeId!)).data as C2cDocument;
    // merged into another one: no associations
    if (left || !asks.value || !data.associations || data.associations.images?.length) {
      return;
    }
    route.value = data;
    rememberAsked();
  }

  // the photos come after the page. A question less when the API does not answer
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

  async function place(id: number) {
    try {
      await c2c.association.create({ document_id: routeId!, type: 'r' }, { document_id: id, type: 'i' });
    } catch (error) {
      // the answer was lost, or by someone else meanwhile
      if (!isDoneAlready(error)) {
        throw error;
      }
    }
    placed.value = true;
  }

  /** `comment`: the one of the version of the photo, when its licence changes */
  async function add(comment: string) {
    const listed = photo.value;
    if (saving.value || !listed || !isAuthor()) {
      return;
    }
    saving.value = true;
    failure.value = null;
    try {
      const { data } = await (c2c.image as DocumentService).get(listed.document_id);
      const image = data as C2cDocument & { image_type?: string | null; creator?: { user_id: number } | null };
      // signed out, or in as someone else, meanwhile: nothing in their name
      if (!isAuthor()) {
        return;
      }
      if (image.creator?.user_id !== user.id) {
        notYours.add(listed.document_id);
        chosen.value = null;
        failure.value = 'not_yours';
        return;
      }
      if (!placed.value) {
        await place(listed.document_id);
        if (!isAuthor()) {
          return;
        }
        rememberAnswered();
      }
      // last: it cannot be undone
      if (licence.value === 'collaborative' && image.image_type === 'personal') {
        image.image_type = 'collaborative';
        await saveImageOnly(image, comment);
        listed.image_type = 'collaborative';
      }
      done.value = true;
    } catch {
      failure.value = placed.value ? 'licence' : 'photo';
    } finally {
      saving.value = false;
    }
  }

  return {
    shown,
    route,
    photos,
    chosen,
    photo,
    licence,
    saving,
    placed,
    done,
    failure,
    add,
    notNow() {
      placed.value = false;
      notNow();
    },
    neverAgain() {
      placed.value = false;
      neverAgain();
    },
  };
}
