<template>
  <div class="association-items">
    <h2 class="title is-2">
      {{ $filters.uppercaseFirstLetter($gettext(arrayName)) }}
    </h2>

    <div
      v-for="child of children"
      :key="child.document.document_id"
      class="columns is-mobile is-gapless document-row has-hover-background"
    >
      <div class="column">
        <document-link v-if="childType === 'profile'" :document="child.document" target="_blank">
          @{{ child.document.forum_username }} (<document-title :document="child.document" />)
        </document-link>

        <pretty-waypoint-link
          v-else-if="childType === 'waypoint'"
          :waypoint="child.document"
          :visited="false"
          target="_blank"
        />

        <pretty-book-link v-else-if="childType === 'book'" :book="child.document" :visited="false" target="_blank" />

        <association-outing-link v-else-if="childType === 'outing'" :outing="child.document" />

        <association-image-link v-else-if="childType === 'image'" :image="child.document" />

        <pretty-route-link
          v-else-if="childType === 'route'"
          :route="child.document"
          hide-orientation
          hide-height-diff-difficulties
          :visited="false"
          target="_blank"
        />

        <document-link v-else :document="child.document" target="_blank" />
      </div>
      <div class="column is-narrow">
        <!-- no button when the user may not remove it; disabled with why when a rule of the API refuses it -->
        <button
          v-if="!child.hidden"
          class="button is-small is-pulled-right"
          :class="{
            'is-loading': promise.loading,
            'is-danger': child.status === 'current',
            'is-info': child.status === 'deleted',
            'is-success': child.status === 'proposition',
          }"
          :disabled="child.disabled"
          :title="child.title ?? undefined"
          @click="onclick(child)"
        >
          {{ child.buttonLabel }}
        </button>
      </div>
    </div>

    <last-image-link-window
      v-if="lastLink"
      ref="lastLinkWindow"
      :parent="parent"
      :child="lastLink.child"
      :image="lastLink.image"
      @unlinked="onUnlinked"
      @deleted="onImageDeleted"
    />

    <div
      v-if="propositions && propositions.total !== propositions.documents.length"
      class="has-text-grey-light has-text-centered"
      v-translate
    >
      Too many results: please refine your search.
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useTemplateRef, type PropType } from 'vue';

import AssociationImageLink from './AssociationImageLink.vue';
import AssociationOutingLink from './AssociationOutingLink.vue';
import LastImageLinkWindow from './LastImageLinkWindow.vue';

import c2c from '@/js/apis/c2c';
import type { DocumentRef } from '@/js/apis/c2c/types';
import { associatedCount, type RemovalBlock, useAssociationRights } from '@/js/composables/association-rights';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

type Child = {
  sortKey: string;
  document: C2cDocument;
  status: 'current' | 'deleted' | 'proposition';
  buttonLabel: string;
  disabled: boolean;
  hidden: boolean;
  title: string | null;
  // removing it is refused (its last document): the image, to delete it or leave it orphan instead
  lastLinkOf: { image: C2cDocument | null } | null;
};

const props = defineProps({
  parent: {
    type: Object as PropType<C2cDocument>,
    required: true,
  },
  arrayName: {
    type: String,
    required: true,
  },
  childType: {
    type: String,
    required: true,
  },
  current: {
    type: Array as PropType<C2cDocument[]>,
    required: true,
  },
  propositions: {
    type: Object as PropType<{ total: number; documents: C2cDocument[] }>,
    default: null,
  },
  forbiddenChildren: {
    type: Array as PropType<C2cDocument[]>,
    default: null,
  },
  // the images listed, read whole, when known
  images: {
    type: Object as PropType<Record<number, C2cDocument>>,
    default: () => ({}),
  },
});

const { canAdd, canRemove, removalBlock, lastImageLinkOptions } = useAssociationRights();
const { $documentUtils, $gettext } = useGlobalProperties();

// why a rule of the API refuses to remove an association
const BLOCK_TITLES: Record<RemovalBlock, () => string> = {
  last_route: () => $gettext('Last route of the outing'),
  last_user: () => $gettext('Last user of the outing'),
  last_document_of_image: () => $gettext('Last document of the image: delete the image instead'),
};

const promise = ref<{ loading?: boolean }>({});
const deleted = ref<C2cDocument[]>([]);
// the association whose removal is refused, shown in its window
const lastLink = shallowRef<{ child: C2cDocument; image: C2cDocument | null } | null>(null);
const lastLinkWindow = useTemplateRef<{ show(): void }>('lastLinkWindow');

// how many documents each image listed is associated to, when known
const imageCounts = computed(() => {
  const counts: Record<number, number> = {};
  for (const [id, image] of Object.entries(props.images)) {
    counts[Number(id)] = associatedCount(image);
  }
  return counts;
});

// the image whose last document is this association: the page's, or the one listed
const imageOf = (child: C2cDocument) =>
  props.parent.type === 'i' ? props.parent : (props.images[child.document_id!] ?? null);

const children = computed(() => {
  const uniqueDocuments = new Map<number, Child>();

  const append = (array: C2cDocument[] | undefined, status: Child['status'], buttonLabel: string) => {
    for (const document of array ?? []) {
      if (!uniqueDocuments.has(document.document_id!)) {
        const block = status === 'current' ? removalBlock(props.parent, document, imageCounts.value) : null;
        // the last document of an image: the moderators and its author in the deletion period get a window instead
        const image = block === 'last_document_of_image' ? imageOf(document) : null;
        const options = image ? lastImageLinkOptions(image) : null;
        const lastLinkOf = options && (options.canDelete || options.canOrphan) ? { image } : null;
        uniqueDocuments.set(document.document_id!, {
          sortKey: $documentUtils.getDocumentTitle(document).toLowerCase() + document.document_id,
          document,
          status,
          buttonLabel,
          // the window of the last document of an image shows it too: its author may delete it
          hidden: status === 'current' && !canRemove(props.parent, document) && !lastLinkOf,
          disabled:
            status === 'current' ? !!block && !lastLinkOf : !canAdd(props.parent, document, props.forbiddenChildren),
          title: block ? BLOCK_TITLES[block]() : null,
          lastLinkOf,
        });
      }
    }
  };

  append(props.current, 'current', $gettext('Remove'));
  append(deleted.value, 'deleted', $gettext('Put it back'));
  append(props.propositions ? props.propositions.documents : undefined, 'proposition', $gettext('Add'));

  const result = [...uniqueDocuments.values()];
  result.sort((a, b) => (a.sortKey === b.sortKey ? 0 : a.sortKey < b.sortKey ? -1 : 1));

  return result;
});

function add(child: C2cDocument) {
  // for waypoint/waypoint insertion, child/parent order is important :
  // if array name is waypoint_children, then it must be added with
  //
  //     add(parent, child)
  //
  // otherwise, it's inversed : parent document will be the child. So :
  //
  //     add(child, parent)

  let p, c;

  if (props.parent.type === 'w' && props.arrayName === 'waypoints') {
    p = child;
    c = props.parent;
  } else {
    // in all other case, it's the good way
    p = props.parent;
    c = child;
  }

  promise.value = c2c.association.create(p as DocumentRef, c as DocumentRef).then(() => {
    // the association lists of the document are changed in place: the document view shows them
    props.current.push(child);
    deleted.value = deleted.value.filter((doc) => doc.document_id !== child.document_id);
  });
}

function onUnlinked(child: C2cDocument) {
  props.current.splice(props.current.indexOf(child), 1);
  deleted.value.push(child);
}

// deleted: no more in the list, and not put back
function onImageDeleted(imageId: number) {
  const index = props.current.findIndex((document) => document.document_id === imageId);
  if (index !== -1) {
    props.current.splice(index, 1);
  }
}

function remove(child: C2cDocument) {
  promise.value = c2c.association.remove(props.parent as DocumentRef, child as DocumentRef).then(() => {
    onUnlinked(child);
  });
}

function onclick(child: Child) {
  if (child.lastLinkOf) {
    lastLink.value = { child: child.document, image: child.lastLinkOf.image };
    // rendered first, with this association
    nextTick(() => lastLinkWindow.value!.show());
  } else if (child.status === 'current') {
    remove(child.document);
  } else {
    add(child.document);
  }
}
</script>

<style scoped>
.association-items {
  margin-bottom: 1rem;

  h2 {
    margin-bottom: 0.1rem !important;
  }
}

.document-row {
  padding: 2px;
  margin-bottom: 0 !important;
}
</style>
