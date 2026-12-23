// The underlines of the names to link, over the textarea of the editor (MarkdownEditor.vue): a copy of its text, with
// the same font, padding, borders and wrapping, its letters transparent and the words of the suggestions underlined,
// laid over the textarea, which keeps its own behaviour (typing, undo, selection, spell checking, screen readers).

import type { EditorSuggestion } from '@/js/link-suggestions';

/** A part of the copied text: plain text, or the words of a suggestion */
export type OverlayPart = { text: string; suggestion: EditorSuggestion | null };

/** The text cut at the suggestions (in the order of the text, not overlapping) */
export function overlayParts(text: string, suggestions: EditorSuggestion[]): OverlayPart[] {
  const parts: OverlayPart[] = [];
  let at = 0;
  for (const suggestion of [...suggestions].sort((a, b) => a.start - b.start)) {
    if (suggestion.start < at || suggestion.end > text.length) {
      continue;
    }
    if (suggestion.start > at) {
      parts.push({ text: text.slice(at, suggestion.start), suggestion: null });
    }
    parts.push({ text: text.slice(suggestion.start, suggestion.end), suggestion });
    at = suggestion.end;
  }
  // a last empty line has the height of a line in the textarea, not in a div
  const rest = text.slice(at) + (text.endsWith('\n') ? '\u200b' : '');
  if (rest) {
    parts.push({ text: rest, suggestion: null });
  }
  return parts;
}

// what the wrapping of the text depends on
const COPIED = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontVariant',
  'lineHeight',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
  'textIndent',
  'textTransform',
  'direction',
  'whiteSpace',
  'overflowWrap',
  'wordBreak',
  'boxSizing',
  'paddingTop',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderRightWidth',
  'borderTopStyle',
  'borderBottomStyle',
  'borderLeftStyle',
  'borderRightStyle',
] as const;

/**
 * The style of the copy: the metrics of the textarea, at its place and size. Its scroll bar, which the copy has not, is
 * added to its right padding, so that both wrap the lines at the same width
 */
export function mirrorStyle(textarea: HTMLTextAreaElement): Record<string, string> {
  const computed = getComputedStyle(textarea);
  const style: Record<string, string> = {};
  for (const property of COPIED) {
    style[property] = computed[property];
  }
  const borders = parseFloat(computed.borderLeftWidth) + parseFloat(computed.borderRightWidth);
  const scrollbar = Math.max(0, textarea.offsetWidth - textarea.clientWidth - (borders || 0));
  style.paddingRight = `${parseFloat(computed.paddingRight) + scrollbar}px`;
  style.borderColor = 'transparent';
  style.top = `${textarea.offsetTop}px`;
  style.left = `${textarea.offsetLeft}px`;
  style.width = `${textarea.offsetWidth}px`;
  style.height = `${textarea.offsetHeight}px`;
  return style;
}
