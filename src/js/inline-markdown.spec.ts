import { describe, expect, it } from 'vitest';

import { renderInlineMarkdown } from './inline-markdown';

describe('renderInlineMarkdown', () => {
  it('gives an empty text for no markdown', () => {
    expect(renderInlineMarkdown(null)).toBe('');
    expect(renderInlineMarkdown(undefined)).toBe('');
    expect(renderInlineMarkdown('  \n ')).toBe('');
  });

  it('renders emphasis and line breaks', () => {
    expect(renderInlineMarkdown('**Hard** snow, *crampons* useful\n\nsnake_case and _soft_ snow')).toBe(
      '<strong>Hard</strong> snow, <em>crampons</em> useful<br>snake_case and <em>soft</em> snow'
    );
  });

  it('renders list items, drops titles and images, keeps the text of links', () => {
    expect(
      renderInlineMarkdown(
        '## Access\n- road open\n- [[routes/123|the normal route]] and [the forecast](https://example.com) [img=12 right/]'
      )
    ).toBe('Access<br>• road open<br>• the normal route and the forecast');
  });

  it('escapes HTML', () => {
    expect(renderInlineMarkdown('<img src=x onerror=alert(1)> 3 < 4')).toBe(
      '&lt;img src=x onerror=alert(1)&gt; 3 &lt; 4'
    );
  });
});
