<template>
  <!-- in the body: shown over the association editor, itself a modal -->
  <teleport to="body">
    <modal-card ref="modal">
      <template #title>
        <span v-translate>Last document of the image</span>
      </template>

      <p v-translate>
        This image is linked to this document only. Unlinked, it would be linked to no document: nobody would find it
        any more.
      </p>
      <p class="mt-2" v-translate>If it belongs to another document, link it there first, then unlink it here.</p>
      <p v-if="canOrphan" class="mt-2 has-text-grey" v-translate>
        Left orphan, it is listed in the orphan images tab of the moderation.
      </p>
      <div v-if="error" class="notification is-warning mt-2">{{ error }}</div>

      <template #footer>
        <div>
          <button v-if="canDelete" class="button is-danger" :disabled="loading" @click="onDelete" v-translate>
            Delete the image
          </button>
          <button
            v-if="canOrphan"
            class="button is-warning"
            :class="{ 'is-loading': loading }"
            @click="onOrphan"
            v-translate
          >
            Leave it orphan
          </button>
          <button class="button" :disabled="loading" @click="hide" v-translate>Cancel</button>
        </div>
      </template>
    </modal-card>

    <!-- from the page of the image itself, its deletion goes to the image list as usual -->
    <delete-document-window
      v-if="canDelete"
      ref="deleteWindow"
      :document="image!"
      :stay-on-page="!imageIsParent"
      @deleted="emit('deleted', deletingChild!)"
    />
  </teleport>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, type PropType } from 'vue';

import c2c from '@/js/apis/c2c';
import { apiErrors } from '@/js/apis/c2c/api-errors';
import type { DocumentRef } from '@/js/apis/c2c/types';
import { useAssociationRights } from '@/js/composables/association-rights';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import DeleteDocumentWindow from '@/views/document/utils/windows/DeleteDocumentWindow.vue';

const props = defineProps({
  // the association to remove
  parent: {
    type: Object as PropType<C2cDocument>,
    required: true,
  },
  child: {
    type: Object as PropType<C2cDocument>,
    required: true,
  },
  // the image itself, as read whole (its type and creator): null when unknown, then it is not deleted from here
  image: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
});

// unlinked: left orphan, it can be put back; deleted: gone with all its links
// with the association submitted: the user may pick another one before the answer
const emit = defineEmits<{ unlinked: [child: C2cDocument]; deleted: [child: C2cDocument] }>();

const { $gettext } = useGlobalProperties();
const { lastImageLinkOptions } = useAssociationRights();

const modal = useTemplateRef<{ show(): void; hide(): void }>('modal');
const deleteWindow = useTemplateRef<{ show(): void }>('deleteWindow');

const loading = ref(false);
// the association whose image is being deleted
let deletingChild: C2cDocument | null = null;
const error = ref<string | null>(null);

const imageIsParent = computed(() => props.image?.document_id === props.parent.document_id);

const options = computed(() => lastImageLinkOptions(props.image));
const canDelete = computed(() => options.value.canDelete);
const canOrphan = computed(() => options.value.canOrphan);

function show() {
  error.value = null;
  modal.value!.show();
}

function hide() {
  modal.value!.hide();
}

function onDelete() {
  deletingChild = props.child;
  hide();
  deleteWindow.value!.show();
}

function onOrphan() {
  const child = props.child;
  loading.value = true;
  error.value = null;
  c2c.association.remove(props.parent as DocumentRef, child as DocumentRef, { allowOrphan: true }).then(
    () => {
      loading.value = false;
      hide();
      emit('unlinked', child);
    },
    (reason: unknown) => {
      loading.value = false;
      error.value = $gettext(apiErrors(reason)[0]!.description, 'API message');
    }
  );
}

defineExpose({ show });
</script>
