import { describe, expect, it } from 'vitest';

import { mirrorStyle, overlayParts } from './underline-overlay';

import type { EditorSuggestion } from '@/js/link-suggestions';

const at = (start: number, end: number): EditorSuggestion => ({
  field: 'description',
  start,
  end,
  matched: '',
  mentions: [],
  target: {
    document_id: 1,
    document_type: 'w',
    waypoint_type: null,
    title: null,
    title_prefix: null,
    elevation: null,
    areas: [],
  },
});

describe('overlayParts', () => {
  it('cuts the text at the suggestions, in the order of the text', () => {
    const text = 'Du col au refuge.';
    const col = at(3, 6);
    const refuge = at(10, 16);
    expect(overlayParts(text, [refuge, col])).toEqual([
      { text: 'Du ', suggestion: null },
      { text: 'col', suggestion: col },
      { text: ' au ', suggestion: null },
      { text: 'refuge', suggestion: refuge },
      { text: '.', suggestion: null },
    ]);
  });

  it('leaves out a suggestion overlapping another or beyond the text', () => {
    const text = 'Du col.';
    expect(overlayParts(text, [at(3, 6), at(4, 6), at(5, 20)]).map((p) => p.text)).toEqual(['Du ', 'col', '.']);
  });

  it('keeps the height of a last empty line', () => {
    expect(overlayParts('a\n', []).map((p) => p.text)).toEqual(['a\n\u200b']);
    expect(overlayParts('', [])).toEqual([]);
  });
});

describe('mirrorStyle', () => {
  it('copies the metrics of the textarea, its scroll bar added to the right padding', () => {
    const textarea = document.createElement('textarea');
    textarea.style.fontFamily = 'monospace';
    textarea.style.paddingRight = '8px';
    textarea.style.borderLeftWidth = '1px';
    textarea.style.borderRightWidth = '1px';
    textarea.style.borderStyle = 'solid';
    document.body.append(textarea);
    // jsdom lays nothing out: a textarea 300 px wide, 283 px inside its borders and its 15 px scroll bar
    Object.defineProperty(textarea, 'offsetWidth', { value: 300 });
    Object.defineProperty(textarea, 'clientWidth', { value: 283 });
    Object.defineProperty(textarea, 'offsetHeight', { value: 120 });

    const style = mirrorStyle(textarea);
    expect(style.fontFamily).toBe('monospace');
    expect(style.paddingRight).toBe('23px');
    expect(style.width).toBe('300px');
    expect(style.height).toBe('120px');
    expect(style.borderColor).toBe('transparent');
    textarea.remove();
  });
});
