import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';

import WaypointEditionView from './WaypointEditionView.vue';
import { mountEdition } from './edition-test-utils';

import type { AccessSuggestions } from '@/js/composables/access-suggestions';

vi.mock('./utils/document-edition', async (importOriginal) => {
  const { fakeEdition } = await import('./edition-test-utils');
  return { ...(await importOriginal<object>()), useDocumentEdition: fakeEdition.use };
});
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }));

const expand = vi.fn();
const FormSection = defineComponent({
  setup(_, { expose, slots }) {
    expose({ expand });
    return () => h('div', slots.default?.());
  },
});

describe('WaypointEditionView', () => {
  it('opens the associations of a new waypoint once its type needs an access', async () => {
    const { document, setDocument } = mountEdition(WaypointEditionView, 'waypoint', [], { FormSection });
    setDocument({ type: 'w', waypoint_type: undefined, geometry: null, associations: { waypoints: [] } });
    await flushPromises();
    expect(expand).not.toHaveBeenCalled();

    document().waypoint_type = 'summit';
    await nextTick();
    expect(expand).not.toHaveBeenCalled();

    document().waypoint_type = 'hut';
    await nextTick();
    expect(expand).toHaveBeenCalledTimes(1);
  });

  it('saves once the access being created is linked', async () => {
    const { wrapper, save, setDocument } = mountEdition(WaypointEditionView, 'waypoint', [], { FormSection });
    setDocument({ type: 'w', waypoint_type: 'hut', geometry: null, associations: { waypoints: [] } });
    await flushPromises();
    const container = wrapper.findComponent({ name: 'EditionContainer' });
    const { access } = wrapper.findComponent({ name: 'AccessPanel' }).props() as { access: AccessSuggestions };

    expect(wrapper.findComponent({ name: 'AccessPanel' }).props('documentSaving')).toBe(false);
    access.savingCreation.value = true;
    await nextTick();
    expect(container.props('isLoading')).toBe(true);
    container.vm.$emit('save', 'comment');
    expect(save).not.toHaveBeenCalled();

    access.savingCreation.value = false;
    await nextTick();
    expect(container.props('isLoading')).toBe(false);
    container.vm.$emit('save', 'comment');
    expect(save).toHaveBeenCalledExactlyOnceWith('comment');
  });
});
