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

// the first photos of the outing only: more are too many to choose from, and to read
const PHOTOS_MAX = 20;
// the photos read at the same time
const READ_AT_ONCE = 4;

export type Licence = 'collaborative' | 'personal';
export type Photo = Image & { image_type?: string | null; locales?: { title?: string | null }[] };

/** What went wrong: the photo is of someone else, it is not on the route, or it is, with its former licence */
type Failure = 'not_yours' | 'photo' | 'licence';

export function useRoutePhotoQuestion(outing: Outing) {
  const question = useRouteQuestion(outing, 'photo');
  const { routeId, isAuthor, isSameRoute, allowed, wasAsked, rememberAsked, rememberAnswered } = question;

  const listed = computed(() =>
    ((outing.associations?.images ?? []) as Photo[])
      .filter((photo) => photo.image_type !== 'copyright')
      .slice(0, PHOTOS_MAX)
  );
  // only the photos of the author. The outing does not tell who added each one: with a single participant the personal
  // ones are theirs, else each photo is read
  const isAlone = computed(() => {
    const users = outing.associations?.users;
    return users?.length === 1 && users[0].document_id === outing.author?.user_id;
  });
  const theirs = reactive(new Map<number, boolean>());
  const isKnown = (one: Photo) => isAlone.value && one.image_type === 'personal';
  const photos = computed(() => listed.value.filter((one) => theirs.get(one.document_id) ?? isKnown(one)));
  const asks = computed(() => allowed.value && listed.value.length > 0);

  const route = shallowRef<C2cDocument | null>(null);
  const chosen = ref<number | null>(null);
  /** On the route, its licence maybe not saved yet: no other photo is added then, even if it leaves the outing */
  const placed = shallowRef<Photo | null>(null);
  const photo = computed(() => placed.value ?? photos.value.find((one) => one.document_id === chosen.value) ?? null);
  const licence = ref<Licence>('collaborative');
  const saving = ref(false);
  const done = ref(false);
  const failure = ref<Failure | null>(null);

  const shown = computed(
    () =>
      done.value ||
      (route.value !== null &&
        (placed.value ? isAuthor() : photos.value.length > 0 && (asks.value || (saving.value && isAuthor()))))
  );

  // reading the route
  const loading = ref(false);
  /** Whether the question is asked on this page, answered or not; null while it is not known */
  const asked = computed(() => {
    if (wasAsked() || shown.value) {
      return true;
    }
    const isReading = route.value && listed.value.some((one) => !isKnown(one) && !theirs.has(one.document_id));
    return asks.value && (loading.value || isReading) ? null : false;
  });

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
  }

  const readImage = async (id: number) =>
    (await (c2c.image as DocumentService).get(id)).data as C2cDocument & {
      image_type?: string | null;
      creator?: { user_id: number } | null;
    };
  const isTheirs = (image: Awaited<ReturnType<typeof readImage>>) => image.creator?.user_id === outing.author?.user_id;

  // the photos to read, also those added since, by READ_AT_ONCE readers in all; proposed all at once. A photo that cannot
  // be read is not proposed
  const seen = new Set<number>();
  const toRead: number[] = [];
  const found = new Map<number, boolean>();
  let readers = 0;
  async function startReader() {
    readers++;
    for (let id = toRead.shift(); id !== undefined && !left; id = toRead.shift()) {
      found.set(id, await readImage(id).then(isTheirs, () => false));
    }
    readers--;
    if (!readers) {
      found.forEach((yes, id) => theirs.set(id, yes));
      found.clear();
    }
  }
  watch(
    () => (route.value ? listed.value.filter((one) => !isKnown(one)).map((one) => one.document_id) : []),
    (ids) => {
      toRead.push(...ids.filter((id) => !seen.has(id)));
      ids.forEach((id) => seen.add(id));
      while (toRead.length && readers < READ_AT_ONCE) {
        void startReader();
      }
    }
  );

  // asked once it is seen
  watch(
    () => shown.value && !done.value,
    (now) => {
      if (now && asks.value) {
        rememberAsked();
      }
    }
  );

  // the photos come after the page. A question less when the API does not answer
  let loaded = false;
  watch(
    asks,
    (now) => {
      if (now && !loaded) {
        loaded = true;
        loading.value = true;
        load()
          .catch(() => undefined)
          .finally(() => {
            loading.value = false;
          });
      }
    },
    { immediate: true }
  );

  async function place(added: Photo) {
    try {
      await c2c.association.create({ document_id: routeId!, type: 'r' }, { document_id: added.document_id, type: 'i' });
    } catch (error) {
      // the answer was lost, or by someone else meanwhile
      if (!isDoneAlready(error)) {
        throw error;
      }
    }
    placed.value = added;
  }

  /** `comment`: the one of the version of the photo, when its licence changes */
  async function add(comment: string) {
    const added = photo.value;
    if (saving.value || !added || !isAuthor()) {
      return;
    }
    saving.value = true;
    failure.value = null;
    try {
      const image = await readImage(added.document_id);
      // signed out, or in as someone else, meanwhile: nothing in their name
      if (!isAuthor()) {
        return;
      }
      if (!isTheirs(image)) {
        theirs.set(added.document_id, false);
        chosen.value = null;
        failure.value = 'not_yours';
        return;
      }
      if (!placed.value) {
        // another route meanwhile: the question was about the former one
        if (!isSameRoute()) {
          return;
        }
        await place(added);
        if (!isAuthor()) {
          return;
        }
        rememberAnswered();
      }
      // last: it cannot be undone
      if (licence.value === 'collaborative' && image.image_type === 'personal') {
        image.image_type = 'collaborative';
        await saveImageOnly(image, comment);
        added.image_type = 'collaborative';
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
    asked,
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
    /** None is good enough: the route is asked about again on another outing */
    noGoodPhoto: question.rememberNoAnswer,
    notNow() {
      placed.value = null;
      question.notNow();
    },
    neverAgain() {
      placed.value = null;
      question.neverAgain();
    },
  };
}
