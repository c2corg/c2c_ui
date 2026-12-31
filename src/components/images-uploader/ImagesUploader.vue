<template>
  <modal-card ref="modal" class="images-uploader" :label="$gettext('Add images')" wide>
    <div class="columns is-multiline images-uploader-files">
      <div
        v-for="(image, key) of images"
        :key="key"
        class="column is-one-third-widescreen is-half-desktop is-half-tablet is-12-mobile"
        :class="{ 'is-upload-failed': image.status === 'FAILED' }"
      >
        <image-uploader
          :categories-edition="categoriesEdition"
          :status="image.status"
          :data-url="image.dataUrl ?? undefined"
          :percent-completed="image.percentCompleted"
          :document="image.document"
          :is-initial="image.status === 'INITIAL'"
          :is-saving="image.status === 'SAVING'"
          :is-success="image.status === 'SUCCESS'"
          :is-failed="image.status === 'FAILED'"
          :can-rotate="Boolean(image.dataUrl) && canRender(image.file)"
          :same-photo="image.samePhoto"
          @choose="onChoose(image, $event)"
          @reload-same-photo="loadSamePhoto(image)"
          @delete-image="onDeleteImage(image)"
          @rotate-image="onRotateImage(image, $event)"
          @retry-upload="startUpload(image)"
        />
      </div>

      <div class="column is-one-third-widescreen is-half-desktop is-half-tablet is-12-mobile">
        <div class="images-uploader-message" :class="{ 'images-uploader-message-dragover': dragOver }">
          <input
            ref="fileInput"
            type="file"
            @change="onFilesChange"
            @dragenter="dragOver = true"
            @dragover="dragOver = true"
            @dragleave="dragOver = false"
            @drop="dragOver = false"
            multiple
            accept="image/*,.heic,.heif"
            class="input-file"
          />
          <!-- this message contains HTML -->
          <!-- eslint-disable-next-line vue/no-v-html -->
          <span v-html="$gettext('Drop images here or click to upload')" />
        </div>
      </div>
    </div>

    <template #footer>
      <!-- the progress of all the photos, on the top edge of the footer. The button says it in words -->
      <progress
        v-if="batch.sending"
        class="progress is-primary upload-progress"
        :value="batch.percent"
        max="100"
        aria-hidden="true"
      />
      <!-- always there, for the screen readers to announce what appears in it -->
      <div class="upload-status" role="status">
        <button v-if="failedCount" type="button" class="upload-failed has-text-danger" @click="showFailed">
          {{ $ngettext('%{n} image failed', '%{n} images failed', failedCount) }}
        </button>
      </div>
      <div class="buttons">
        <button
          :disabled="Object.keys(images).length === 0"
          class="button is-information"
          @click="categoriesEdition = !categoriesEdition"
        >
          <span v-if="categoriesEdition" v-translate>Edit titles</span>
          <span v-else v-translate>Edit categories</span>
        </button>
        <button
          :disabled="!readyForSaving"
          class="button is-primary"
          :class="{ 'is-loading': promise.loading }"
          @click="save"
        >
          {{
            batch.sending
              ? $gettext('Sending %{done}/%{total}', { done: String(batch.done), total: String(batch.total) })
              : $gettext('Save')
          }}
        </button>
        <button class="button is-warning" @click="hide" v-translate>Close</button>
      </div>
    </template>
  </modal-card>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch, type PropType } from 'vue';
import { useRoute } from 'vue-router';

import ImageUploader from './ImageUploader.vue';

import c2c from '@/js/apis/c2c';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { CONFIDENT_FIT, locateImages, readTrack } from '@/js/geo/locate-images';
import { findSamePhoto, loadEditableImage, saveImageTitle, titleLang, type ListedImage } from '@/js/image-title';
import { whenModernThumbnailReady, type Image } from '@/js/image-urls';
import { scrollBehavior } from '@/js/reduced-motion';
import { refreshOutingQuality } from '@/js/refresh-outing-quality';
import { notify, toast } from '@/js/toast';
import uploadFile, { canRender } from '@/js/upload-file';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// a photo the document already has: the user chooses to change its title (retitle) or to add the copy (add)
type SamePhoto = {
  documentId: number;
  lang: string;
  title: string;
  // the image to save with the new title, once the user may change it; null while loaded or when it can't be
  image: C2cDocument | null;
  editable: boolean | null;
  // the image could not be loaded (the network): whether the user may change it is not known, the load is asked again
  loadFailed: boolean;
  choice: 'retitle' | 'add' | null;
};

type UploadedImage = {
  file: File;
  key: string;
  document: C2cDocument;
  dataUrl: string | null;
  percentCompleted: number;
  status: 'INITIAL' | 'SAVING' | 'SUCCESS' | 'FAILED';
  errorMessage: string | null;
  samePhoto: SamePhoto | null;
  // the rotation asked for, and the number of the last upload started
  angle: number;
  run: number;
};

const props = defineProps({
  lang: {
    type: String,
    required: true,
  },
  parentDocument: {
    type: Object as PropType<C2cDocument & { article_type?: string | null; activities?: string[] | null }>,
    required: true,
  },
});

const route = useRoute();
const { $documentUtils, $gettext, $ngettext, $language, $user } = useGlobalProperties();

const images = ref<Record<string, UploadedImage>>({});
const categoriesEdition = ref(false);
const promise = ref<{ loading?: boolean }>({});
const dragOver = ref(false);
const modal = useTemplateRef<{ show(): void; hide(): void }>('modal');
const fileInput = useTemplateRef<HTMLInputElement>('fileInput');

const imageType = computed(() => {
  const type = props.parentDocument.type;
  if (type === 'o' || type === 'u' || type === 'x') {
    return 'personal';
  }

  if (type === 'c') {
    return props.parentDocument.article_type === 'collab' ? 'collaborative' : 'personal';
  }

  return 'collaborative';
});

// the images to create: not the photos the user chose to give another title
const documents = computed(() =>
  Object.values(images.value)
    .filter((image) => image.samePhoto?.choice !== 'retitle')
    .map((image) => image.document)
);
const retitled = computed(() => Object.values(images.value).filter((image) => image.samePhoto?.choice === 'retitle'));

// the photos sent or to send (the failed ones apart), and how far they are, in bytes
const batch = computed(() => {
  const values = Object.values(images.value).filter((image) => image.status !== 'FAILED');
  const done = values.filter((image) => image.status === 'SUCCESS').length;
  const size = values.reduce((sum, { file }) => sum + file.size, 0);
  const sent = values.reduce(
    (sum, image) => sum + image.file.size * (image.status === 'SUCCESS' ? 1 : image.percentCompleted / 100),
    0
  );
  return {
    sending: done < values.length,
    done,
    total: values.length,
    percent: size ? Math.floor((sent * 100) / size) : 0,
  };
});
const failedCount = computed(() => Object.values(images.value).filter((image) => image.status === 'FAILED').length);

// the first failed photo in view, its Retry button focused
function showFailed(event: Event) {
  const card = (event.target as HTMLElement).closest('.images-uploader')?.querySelector('.is-upload-failed');
  card?.querySelector<HTMLButtonElement>('.buttons-if-failed button')?.focus({ preventScroll: true });
  card?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
}

const readyForSaving = computed(() => {
  const values = Object.values(images.value);
  return (
    values.length !== 0 &&
    values.every(
      (image) =>
        image.status === 'SUCCESS' &&
        (!image.samePhoto ||
          image.samePhoto.choice === 'add' ||
          (image.samePhoto.choice === 'retitle' && image.samePhoto.image !== null))
    )
  );
});

const associationsArrayName = computed(() => $documentUtils.getAssociationArrayName(props.parentDocument));

function preventDrag(event: Event) {
  if (event.target !== fileInput.value) {
    event.preventDefault();
  }
}

function show() {
  modal.value!.show();
}

function hide() {
  modal.value!.hide();
}

function clean() {
  Object.values(images.value).forEach(revokePreview);
  images.value = {};
  categoriesEdition.value = false;
  promise.value = {};
  dragOver.value = false;
}

// the previews are object URLs of the files: freed when replaced or dropped
function revokePreview(image: UploadedImage) {
  if (image.dataUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(image.dataUrl);
  }
}

function onDeleteImage(image: UploadedImage) {
  revokePreview(image);
  if (images.value[image.key]) {
    images.value = Object.fromEntries(Object.entries(images.value).filter(([key]) => key !== image.key));
  }
}

// build an object that ships all data needed for one file to upload :
// file : OS file object to upload
// key : unique key that identify it
// document : c2c document that will be saved once the file is uploaded
// dataUrl : raw representation of the image (used in HTML src attribute)
// status : INITIAL, SAVING, SUCCESS or FAILED
// percentCompleted : no comment :)
// errorMessage : not yet used ?
function buildImageObject(file: File, key: string): UploadedImage {
  const parent = props.parentDocument;
  const document = $documentUtils.buildDocument('image', props.lang) as C2cDocument & Record<string, unknown>;
  document.activities = parent.activities ? parent.activities.slice(0) : [];
  document.geometry!.geom = parent.geometry ? parent.geometry.geom : null;
  document.file_size = file.size;
  document.image_type = imageType.value;
  document.quality = 'medium';
  document.associations![associationsArrayName.value] = [{ document_id: parent.document_id }];

  return {
    file,
    key,
    document,
    dataUrl: null,
    percentCompleted: 0,
    status: 'INITIAL',
    errorMessage: null,
    samePhoto: null,
    angle: 0,
    run: 0,
  };
}

// the uploaded photo is one of the document already: the user is asked whether it was to change its title
function checkSamePhoto(image: UploadedImage) {
  const existing = props.parentDocument.associations?.images as (ListedImage & { document_id: number })[] | undefined;
  const same = findSamePhoto(image.document as ListedImage, existing ?? []);
  if (!same) {
    image.samePhoto = null;
    return;
  }
  const lang = titleLang(same, props.lang);
  const title = same.locales?.[0]?.title ?? '';
  image.samePhoto = {
    documentId: same.document_id,
    lang,
    title,
    image: null,
    editable: null,
    loadFailed: false,
    choice: null,
  };
  // the title field of the card is the new title: the current one to start with
  image.document.locales![0].title = title;
  loadSamePhoto(image);
}

// the image to save with the new title (its current versions), and whether the user may change it
function loadSamePhoto(image: UploadedImage) {
  const same = image.samePhoto!;
  same.image = null;
  same.loadFailed = false;
  loadEditableImage(same.documentId, same.lang, $user)
    .then(({ image: loaded, editable }) => {
      if (image.samePhoto === same) {
        same.editable = editable;
        same.image = editable ? loaded : null;
        // its current title (another one may have been saved meanwhile) is the one an unchanged title is compared to,
        // and the new title to start with while the user has not changed it
        const current = loaded.locales?.[0]?.title ?? same.title;
        if (image.document.locales![0].title === same.title) {
          image.document.locales![0].title = current;
        }
        same.title = current;
      }
    })
    .catch(() => {
      // not known (the network): the card offers to try again
      if (image.samePhoto === same) {
        same.loadFailed = true;
      }
    });
}

function onChoose(image: UploadedImage, choice: 'retitle' | 'add' | null) {
  if (image.samePhoto) {
    image.samePhoto.choice = choice;
    if (choice === 'add' && image.document.locales![0].title === image.samePhoto.title) {
      // a copy with the same title is what made the duplicates: the user gives it its own
      image.document.locales![0].title = '';
    } else if (choice === 'retitle' && !image.document.locales![0].title) {
      image.document.locales![0].title = image.samePhoto.title;
    }
  }
}

function onUploadProgress(event: { loaded: number; total?: number }, image: UploadedImage) {
  image.status = 'SAVING';
  // unknown (undefined) or 0: the last percentage stays, rather than a NaN that would spoil the one of the batch
  if (event.total) {
    image.percentCompleted = Math.floor((event.loaded * 100) / event.total);
  }
}

function onUploadSuccess(document: Record<string, unknown>, image: UploadedImage) {
  image.status = 'SUCCESS';

  Object.assign(image.document, document);
  checkSamePhoto(image);
}

function onUploadFailure(event: unknown, image: UploadedImage) {
  image.percentCompleted = 100;
  image.status = 'FAILED';
  image.errorMessage = (event as { message?: string } | undefined)?.message ?? $gettext('Image could not be processed');
}

// A photo turned or sent again while its previous upload is queued or running: only the last one counts
function startUpload(image: UploadedImage, angle = image.angle) {
  const run = ++image.run;
  const isLast = () => image.run === run;
  image.angle = angle;
  image.status = 'INITIAL';
  image.percentCompleted = 0;

  uploadFile(
    image.file,
    angle,
    /*onDataUrlReady =*/ (dataUrl) => {
      if (isLast()) {
        revokePreview(image);
        image.dataUrl = dataUrl;
      } else if (dataUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(dataUrl);
      }
    },
    (event) => {
      if (isLast()) {
        onUploadProgress(event as { loaded: number; total?: number }, image);
      }
    },
    (document) => {
      if (isLast()) {
        onUploadSuccess(document, image);
      }
    },
    (event) => {
      if (isLast()) {
        onUploadFailure(event, image);
      }
    }
  );
}

function onFilesChange(event: Event) {
  const input = event.target as HTMLInputElement;
  for (const file of input.files ?? []) {
    const key = file.name + '#' + file.lastModified;

    if (images.value[key] === undefined) {
      const image = buildImageObject(file, key);

      images.value = { ...images.value, [image.key]: image };
      // the reactive image: the upload callbacks update its status and progress
      startUpload(images.value[image.key]);
    }
  }

  // clean HTML input : if user delete upload, and re-upload same image
  input.value = '';
}

function onRotateImage(image: UploadedImage, angle: number) {
  startUpload(image, angle);
}

// the images of an outing without a location of their own (they got the outing's): located on its GPS track (#4259).
// The located ones are copies: the images of the uploader stay as they are, to be located again if the save fails
function locateOnTrack(uploaded: C2cDocument[]) {
  const parent = props.parentDocument as C2cDocument & { date_start?: string | null; date_end?: string | null };
  const track = parent.type === 'o' ? readTrack(parent.geometry?.geom_detail) : [];
  if (track.length < 2) {
    return { documents: uploaded, located: 0 };
  }
  const images = uploaded as (C2cDocument & { date_time?: string; camera_name?: string; elevation?: number })[];
  const defaults = [parent.geometry?.geom, ...(parent.associations?.routes ?? []).map((route) => route.geometry?.geom)];
  const locations = locateImages(
    images.map((image) => ({ ...image, geom: image.geometry?.geom })),
    track,
    defaults,
    parent,
    { minFit: CONFIDENT_FIT }
  );
  return {
    documents: images.map((image, i) => {
      const location = locations[i];
      return location
        ? {
            ...image,
            geometry: { ...image.geometry, geom: location.geom },
            elevation: image.elevation ?? location.elevation,
          }
        : image;
    }),
    located: locations.filter(Boolean).length,
  };
}

// the photos the document had, with the titles the user gave them in the uploader; the page shows the new titles
// A title not saved (the image changed meanwhile, the network) keeps the uploader open: the image is loaded again with
// its current versions, and Save tries again; the titles already saved are then unchanged, not sent again
class TitleNotSaved extends Error {}

async function saveTitles() {
  const comment = $gettext('Title changed from the image uploader');
  for (const image of retitled.value) {
    const same = image.samePhoto!;
    const title = (image.document.locales![0].title ?? '').trim();
    if (title === same.title) {
      continue;
    }
    try {
      await saveImageTitle(same.image!, title, comment);
    } catch {
      loadSamePhoto(image);
      throw new TitleNotSaved();
    }
    same.title = title;
    const listed = props.parentDocument.associations?.images?.find((item) => item.document_id === same.documentId);
    if (listed?.locales?.[0]) {
      listed.locales[0].title = title;
    }
  }
}

function save() {
  const { documents: saved, located } = locateOnTrack(documents.value);
  promise.value = { loading: true };
  // once the images are created, a later error must not offer to save them again
  let created = false;
  saveTitles()
    .then(async () => (saved.length ? (await c2c.createImages(saved)).data : { images: [] }))
    .then((data: { images: { document_id: number }[] }) => {
      created = true;
      const response = { data };
      // add result to parent, it will update page
      // we fake a valid img document with enough info to work
      props.parentDocument.associations!.images!.push(
        ...saved.map((img, idx) => ({
          ...img,
          document_id: response.data.images[idx].document_id,
          available_langs: [$language.current!],
          // its AVIF thumbnails may not be built yet: the JPG ones until the page is reloaded
          modernThumbnailsPending: true,
        }))
      );
      if (saved.length) {
        for (const added of props.parentDocument.associations!.images!.slice(-saved.length) as unknown as Image[]) {
          // the document of the list, to update what shows it
          whenModernThumbnailReady(added, () => {
            added.modernThumbnailsPending = false;
          });
        }
      }
      clean();
      hide();

      if (located) {
        notify(
          $ngettext(
            '%{n} image located on the GPS track of the outing',
            '%{n} images located on the GPS track of the outing',
            located
          ),
          'is-success'
        );
      }

      // the images count in the quality of an outing
      const imageIds = response.data.images.map((image: { document_id: number }) => image.document_id);
      if (imageIds.length === 0) {
        // only titles changed
        return;
      }
      refreshOutingQuality(
        props.parentDocument,
        props.lang,
        imageIds,
        $user,
        $gettext('Quality computed again after adding images')
      )
        .then((quality) => {
          if (quality) {
            props.parentDocument.quality = quality;
          }
        })
        // not saved (the outing was changed meanwhile, the network went): the quality is computed on its next edit
        .catch(() => undefined);
    })
    .catch((error: unknown) => {
      if (created) {
        clean();
        hide();
        toast({ message: $gettext('An unknown error occurred.'), type: 'is-danger' });
        return;
      }
      // the API creates all the images or none: the uploader keeps the photos and titles, and Save tries again
      promise.value = {};
      toast({
        message:
          error instanceof TitleNotSaved
            ? $gettext(`An error occurred, couldn't save the title`)
            : $gettext(`An error occurred, couldn't save images`),
        type: 'is-danger',
      });
    });
}

// this component saves its state. It allows an user to close window
// with unsaved images, and re-open it without loosing its images
//
// Here is the issue:
// if the user starts an image load, then closes the window without saving
// and goes to another page, the component won't be reloaded
// and loaded images could be accessible from the next document
// so, if the route changes, we must clean
watch(() => route.fullPath, clean);

onMounted(() => {
  window.addEventListener('dragover', preventDrag, false);
  window.addEventListener('drop', preventDrag, false);
});

onBeforeUnmount(() => {
  window.removeEventListener('dragover', preventDrag);
  window.removeEventListener('drop', preventDrag);
});

// the document header opens it
defineExpose({ show });
</script>

<style scoped>
@import '@/assets/css/media.css';

/* TODO : modal background color with more alpha in Variables */

.images-uploader {
  :deep(.modal-card-foot) {
    position: relative;
    flex-wrap: wrap;
  }

  /* one row on phones too: the long labels wrap on two lines, rather than the last button under the others */
  .buttons {
    flex-wrap: nowrap;
    align-items: stretch;
    width: 100%;
    /* Bulma pulls the last block up by the margin of its buttons, which have none here */
    margin-bottom: 0;

    > .button {
      height: auto;
      margin-bottom: 0;
      white-space: normal;
    }
  }

  .upload-progress {
    position: absolute;
    top: 0;
    left: 0;
    height: 4px;
    margin: 0;
    border-radius: 0;
  }

  .upload-status {
    flex-basis: 100%;
  }

  .upload-failed {
    margin-bottom: 0.5rem;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
    text-decoration: underline;
    cursor: pointer;
  }

  .images-uploader-message {
    position: relative;
    height: 315px;
    text-align: center;
    border: 5px dashed var(--c2c-grey-lighter);
    background: var(--c2c-white-ter);
    transition: 0.2s;
    padding: 1rem;

    input {
      opacity: 0; /* invisible but it's there! */
      width: 100%;
      height: 100%;
      position: absolute;
      top: 0;
      left: 0;
      cursor: pointer;
    }
  }

  .images-uploader-message:hover {
    background: var(--c2c-grey-lightest);
    border: 5px dashed #bbb;
  }

  .images-uploader-message-dragover {
    background: rgb(184, 238, 177);
    border: 5px dashed green;
  }
}

/* less space around the labels, for the three buttons to hold in the width, in German too */
@media screen and (--c2c-phone) {
  .images-uploader {
    :deep(.modal-card-foot) {
      padding-inline: 0.75rem;
    }

    .buttons {
      gap: 0.5rem;

      > .button {
        /* the gap spaces them already */
        margin-inline: 0;
        padding-inline: 0.5em;
      }
    }
  }
}
</style>
