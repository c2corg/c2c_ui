// The texts of the geometry editor, shared by its buttons and its hints (MapEditToolbar.vue) and its help
// (MapEditHelp.vue): one message to translate for each.
import type { EditAction } from './track-editor';

type Gettext = (msgid: string) => string;

/** The keys of the buttons that have one */
export const EDIT_KEYS: Partial<Record<string, string>> = { undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z', delete: 'Del' };

/** The titles of the buttons, without their keys */
export const editButtons = ($gettext: Gettext, closed = false) => ({
  help: $gettext('Help'),
  draw: closed ? $gettext('Draw the area: click to add a point') : $gettext('Draw: click to add a point'),
  rectangle: $gettext('Select the points in a rectangle'),
  undo: $gettext('Undo'),
  redo: $gettext('Redo'),
  more: $gettext('More'),
  newLine: closed ? $gettext('Draw another area') : $gettext('Draw another segment'),
  simplify: $gettext('Simplify: fewer points, the peaks and the hollows kept'),
  densify: $gettext('Densify: a point added in the middle of each segment, twice as many points'),
  merge: $gettext('Join the segments in one'),
  removeTimes: $gettext('Remove the times of the track'),
  touch: $gettext('Touch mode: a tap adds a point at the centre, a point tapped follows the map'),
  reset: $gettext('Reset the geometry'),
  clear: $gettext('Clear the geometry'),
  done: $gettext('Done'),
  drawHere: $gettext('Draw here'),
  split: $gettext('Split into 2 segments, ending and starting here'),
  splitSpan: $gettext('Split: the selection becomes a segment of its own'),
  delete: $gettext('Delete'),
  escape: $gettext('Unselect, stop drawing'),
});

/** The title of the button that deletes the selection */
export const deleteTitle = ($gettext: Gettext, count: number) =>
  count > 1
    ? $gettext('Click to delete the %{count} selected points').replace('%{count}', String(count))
    : $gettext('Click to delete the selected point');

/** What a click (or a tap, in the touch mode) does where the pointer is */
export const editHints = ($gettext: Gettext, touch: boolean): Record<EditAction, string> =>
  touch
    ? {
        add: $gettext('Tap anywhere to add a point at the ✛ cross'),
        'add-after': $gettext('Tap anywhere to add a point at the ✛ cross'),
        insert: $gettext('Tap anywhere to add a point at the ✛ cross'),
        select: $gettext('Tap a point to select it and move it'),
        unselect: $gettext('Tap to unselect'),
        delete: $gettext('Ctrl+click to delete the point'),
        move: $gettext('Pan the map to move the point, tap it again to stop'),
        place: $gettext('Tap to place the point at the ✛ cross'),
        rectangle: $gettext('Drag a rectangle over the points to select'),
        idle: $gettext('Tap a point to select it and move it'),
      }
    : {
        add: $gettext('Click to add a point, double-click to stop drawing'),
        'add-after': $gettext('Click to add a point after the selected one'),
        insert: $gettext('Click or drag to add a point on the track'),
        select: $gettext('Click to select the point, drag to move it'),
        unselect: $gettext('Click to unselect'),
        delete: $gettext('Ctrl+click to delete the point'),
        move: $gettext('Pan the map to move the point, tap it again to stop'),
        place: $gettext('Click on the map to place the point'),
        rectangle: $gettext('Drag a rectangle over the points to select'),
        idle: $gettext('Click a point to select it'),
      };
