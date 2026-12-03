import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h, isProxy } from 'vue';

import MarkdownEditor from './MarkdownEditor.vue';

const EditorButton = defineComponent({
  name: 'EditorButton',
  props: ['icon'],
  emits: ['click'],
  setup:
    (props, { emit }) =>
    () =>
      h('button', { class: props.icon, onClick: () => emit('click') }),
});

const mountEditor = (modelValue: string, images: { document_id: number; locales?: { title: string }[] }[] = []) =>
  mount(MarkdownEditor, {
    props: { modelValue, images },
    attachTo: document.body,
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
      stubs: { EditorButton, LinkHelper: true, Markdown: true, Thumbnail: true, IconActivity: true },
      directives: { translate: {} },
    },
  });

describe('MarkdownEditor', () => {
  it('keeps its selection helper (around the textarea) as it is, not proxied', () => {
    const wrapper = mountEditor('Text');

    const { selection } = wrapper.vm as unknown as { selection: object };
    expect(selection).toBeTruthy();
    expect(isProxy(selection)).toBe(false);
  });

  it('shows the value, and follows it', async () => {
    const wrapper = mountEditor('Text');
    const textarea = wrapper.find('textarea').element;
    expect(textarea.value).toBe('Text');

    await wrapper.setProps({ modelValue: 'Other text' });
    expect(textarea.value).toBe('Other text');
  });

  it('gives its text while it is typed, the caret staying where it is when the parent gives it back', async () => {
    const wrapper = mountEditor('Avant');
    const textarea = wrapper.get('textarea').element as HTMLTextAreaElement;

    textarea.value = 'Avant, tapé';
    textarea.setSelectionRange(3, 3);
    await wrapper.get('textarea').trigger('input');
    expect(wrapper.emitted('update:modelValue')).toEqual([['Avant, tapé']]);

    // v-model: the same text back
    await wrapper.setProps({ modelValue: 'Avant, tapé' });
    expect(textarea.selectionStart).toBe(3);
    wrapper.unmount();
  });

  it('puts the selected text in bold, then back', async () => {
    const wrapper = mountEditor('a bold word');
    const textarea = wrapper.find('textarea').element;
    textarea.setSelectionRange(2, 6);

    await wrapper.find('button.bold').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['a **bold** word']);

    await wrapper.find('button.bold').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['a bold word']);
    wrapper.unmount();
  });

  it('makes a list of the selected lines', async () => {
    const wrapper = mountEditor('one\ntwo');
    wrapper.find('textarea').element.setSelectionRange(0, 7);

    await wrapper.find('button.list-ul').trigger('click');

    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['* one\n* two']);
    wrapper.unmount();
  });

  it('inserts an image of the document with its id and its title, the cursor after it', async () => {
    const wrapper = mountEditor('Before', [{ document_id: 12, locales: [{ title: 'The summit' }] }]);
    const textarea = wrapper.find('textarea').element;
    textarea.setSelectionRange(6, 6);

    await wrapper.find('button.image').trigger('click');
    await wrapper.find('.image-choice').trigger('click');

    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Before\n\n[img=12 right]The summit[/img]\n\n']);
    expect(textarea.selectionStart).toBe(textarea.value.length);
    expect(wrapper.find('.helper-panel').exists()).toBe(false);
    wrapper.unmount();
  });

  it('says how to add images when the document has none, and still inserts the code of another one', async () => {
    const wrapper = mountEditor('');

    await wrapper.find('button.image').trigger('click');
    expect(wrapper.find('.image-choice').exists()).toBe(false);
    expect(wrapper.find('.helper-panel').text()).toContain('This document has no image yet');

    await wrapper.find('.helper-panel button.is-text').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['\n\n[img=IMAGE_ID right]Legend[/img]\n\n']);
    wrapper.unmount();
  });

  it('inserts the chosen emoji at the cursor', async () => {
    const wrapper = mountEditor('Great day');
    wrapper.find('textarea').element.setSelectionRange(5, 5);

    await wrapper.find('button.grin').trigger('click');
    await wrapper.find('.emoji-choice[title=":sunglasses:"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Great:sunglasses: day']);

    await wrapper.find('button.grin').trigger('click');
    await wrapper.find('.emoji-choice[title=":rock_climbing:"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['Great:sunglasses::rock_climbing: day']);
    wrapper.unmount();
  });
});
