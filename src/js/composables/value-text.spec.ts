import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { h } from 'vue';

import { useValueText } from './value-text';

const valueText = () => {
  let text!: ReturnType<typeof useValueText>;
  mount(
    {
      setup() {
        text = useValueText();
        return () => h('div');
      },
    },
    {
      global: {
        config: {
          globalProperties: {
            $gettext: (s: string, context?: string) => `${context}:${s}`,
            $dateUtils: { month: (index: number) => ['janvier', 'février', 'mars'][index] },
          } as never,
        },
      },
    }
  );
  return text;
};

describe('useValueText', () => {
  it('translates a value in the context of its attribute', () => {
    expect(valueText()('summit', 'waypoint_types')).toBe('waypoint_types:summit');
  });

  it('names the months in the current language, not as messages to translate', () => {
    const text = valueText();
    expect(text('jan', 'months')).toBe('janvier');
    expect(text('mar', 'months')).toBe('mars');
    // not a month code: shown as it is
    expect(text('spring', 'months')).toBe('spring');
  });
});
