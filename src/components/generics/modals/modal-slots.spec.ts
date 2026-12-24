import { mount as mountComponent } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import ModalCard from './ModalCard.vue';
import ModalWindow from './ModalWindow.vue';

// The parent templates are compiled like the app's: named slots are passed with <template #name>
// (Vue 3 condenses whitespace by default)
const parent = (template: string) => ({
  template,
  components: { ModalCard, ModalWindow },
});

const mount = (component: ReturnType<typeof parent>) =>
  mountComponent(component, {
    global: { config: { globalProperties: { $gettext: (text: string) => text } as never }, stubs: { FaIcon: true } },
  });

describe('ModalWindow slots', () => {
  it('renders the header and footer passed with v-slot', () => {
    const wrapper = mount(
      parent(`<modal-window>
        <template #header><span>Delete this document</span></template>
        <p>Body</p>
        <template #footer><button>OK</button></template>
      </modal-window>`)
    );

    expect(wrapper.find('header').text()).toBe('Delete this document');
    expect(wrapper.find('footer button').text()).toBe('OK');
    expect(wrapper.find('.modal-content > p').text()).toBe('Body');
  });

  it('renders no header nor footer when they are not passed', () => {
    const wrapper = mount(parent(`<modal-window><p>Body</p></modal-window>`));

    expect(wrapper.find('header').exists()).toBe(false);
    expect(wrapper.find('footer').exists()).toBe(false);
    expect(wrapper.find('.modal-content > button.close-button').exists()).toBe(true);
  });

  it('renders no header when its v-slot template is not rendered', () => {
    const wrapper = mount(
      parent(`<modal-window>
        <template v-if="false" #header><span>Title</span></template>
      </modal-window>`)
    );

    expect(wrapper.find('header').exists()).toBe(false);
  });
});

describe('ModalCard slots', () => {
  it('renders the title and footer passed with v-slot', () => {
    const wrapper = mount(
      parent(`<modal-card>
        <template #title><span>Merge</span></template>
        <template #footer><button>Save</button></template>
      </modal-card>`)
    );

    expect(wrapper.find('.modal-card-title').text()).toBe('Merge');
    expect(wrapper.find('.modal-card-foot').text()).toBe('Save');
  });

  it('renders no header without a title, but a name for the screen readers', () => {
    const wrapper = mount(parent(`<modal-card label="Add images"><p>Body</p></modal-card>`));

    expect(wrapper.find('[role=dialog]').attributes('aria-label')).toBe('Add images');

    expect(wrapper.find('.modal-card-head').exists()).toBe(false);
    expect(wrapper.find('.modal-card-body').text()).toBe('Body');
  });

  it('renders the actions in the header, and no footer when none is passed', () => {
    const wrapper = mount(
      parent(`<modal-card>
        <template #title><span>Region</span></template>
        <template #actions><a href="#">Full bulletin</a></template>
        <p>Body</p>
      </modal-card>`)
    );

    expect(wrapper.find('.modal-card-head .modal-card-actions a').text()).toBe('Full bulletin');
    // the header wraps on a narrow screen
    expect(wrapper.find('.modal-card-head').classes()).toContain('has-actions');
    expect(wrapper.find('.modal-card-foot').exists()).toBe(false);
  });

  it('renders no actions without them', () => {
    const wrapper = mount(parent(`<modal-card><template #title>T</template><p>Body</p></modal-card>`));

    expect(wrapper.find('.modal-card-actions').exists()).toBe(false);
  });
});

describe('the modals, for a screen reader', () => {
  it('are dialogs named by their title, or by their label without one', () => {
    const card = mount(parent(`<modal-card><template #title>Merge</template></modal-card>`)).get('[role="dialog"]');
    expect(card.get(`#${card.attributes('aria-labelledby')}`).text()).toBe('Merge');
    expect(card.get('button').attributes('aria-label')).toBe('Close');

    const titled = mount(parent(`<modal-window><template #header>Cookies</template></modal-window>`));
    const dialog = titled.get('[role="dialog"]');
    expect(dialog.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe('Cookies');

    const plain = mount(parent(`<modal-window label="Error" is-danger />`)).get('[role="alertdialog"]');
    expect(plain.attributes('aria-label')).toBe('Error');
    expect(plain.attributes('aria-labelledby')).toBeUndefined();
  });
});
