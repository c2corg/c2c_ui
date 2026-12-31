import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';

import ImageUploader from './ImageUploader.vue';

// an uploaded image, its title and licence to choose
const mountUploader = (isModerator: boolean, state: { isInitial?: boolean } = {}) =>
  mount(ImageUploader, {
    props: {
      categoriesEdition: false,
      status: 'success',
      percentCompleted: 100,
      // reactive, as the parent's
      document: reactive({ image_type: 'collaborative', categories: [], locales: [{ title: '' }] }),
      isInitial: false,
      isSaving: false,
      isSuccess: true,
      isFailed: false,
      ...state,
    },
    global: {
      stubs: { DeleteButton: true, RotateButton: true },
      config: {
        globalProperties: {
          $gettext: (text: string, context?: string) => (context ? `${text} [${context}]` : text),
          $user: { isModerator },
          $filters: { uppercaseFirstLetter: (text: string) => text },
        } as never,
      },
    },
  });

const cells = (wrapper: ReturnType<typeof mountUploader>) =>
  wrapper.findAll('.licence-select .column').map((cell) => cell.findAll('span').map((span) => span.text()));

describe('ImageUploader', () => {
  it('shows the image type, and its licence on a second line', () => {
    expect(cells(mountUploader(false))).toEqual([
      ['collaborative [image_types]', 'CC BY-SA'],
      ['personal [image_types]', 'CC BY-NC-ND'],
    ]);
  });

  it('marks a photo not sent yet with a clock', () => {
    const waiting = mountUploader(false, { isInitial: true }).find('.waiting-badge');
    expect(waiting.attributes('aria-label')).toBe('Waiting to be sent');
    expect(mountUploader(false).find('.waiting-badge').exists()).toBe(false);
  });

  it('offers the copyright type to moderators only', () => {
    expect(cells(mountUploader(true))).toEqual([
      ['collaborative [image_types]', 'CC BY-SA'],
      ['personal [image_types]', 'CC BY-NC-ND'],
      ['copyright [image_types]', '©'],
    ]);
  });

  it('selects the type the user clicks', async () => {
    const wrapper = mountUploader(false);
    await wrapper.findAll('.licence-select .column')[1]!.trigger('click');
    expect(wrapper.props('document').image_type).toBe('personal');
    expect(wrapper.find('.has-background-success').text()).toContain('personal');
  });
});
