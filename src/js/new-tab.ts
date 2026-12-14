/** Whether a click is the browser's way to open a link elsewhere: Ctrl (Windows, Linux), Cmd (macOS), Shift (window) */
export const hasNewTabModifier = (event: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }) =>
  !!(event.ctrlKey || event.metaKey || event.shiftKey);

/** A click, or the middle button (`auxclick`, button 1), that opens the link in another tab */
export const opensInNewTab = (event: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; button?: number }) =>
  hasNewTabModifier(event) || event.button === 1;
