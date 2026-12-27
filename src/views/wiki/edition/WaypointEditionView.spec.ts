import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';

import WaypointEditionView from './WaypointEditionView.vue';
import { mountEdition } from './edition-test-utils';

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
});
