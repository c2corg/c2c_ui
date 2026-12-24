// The texts of the geometry editor, shared by its buttons and its hints (MapEditToolbar.vue) and its help
// (MapEditHelp.vue): one message to translate for each.
import type { DrawingMode, EditAction } from './track-editor';

type Gettext = (msgid: string, msgctxt?: string) => string;

/** The keys of the buttons that have one */
export const EDIT_KEYS: Partial<Record<string, string>> = { undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z', delete: 'Del' };

/** The titles of the buttons, without their keys */
export const editButtons = ($gettext: Gettext, closed = false) => ({
  help: $gettext('Help'),
  draw: closed ? $gettext('Draw the area: click to add a point') : $gettext('Draw: click to add a point'),
  mode: $gettext('Drawing mode'),
  rectangle: $gettext('Select the points in a rectangle'),
  undo: $gettext('Undo'),
  redo: $gettext('Redo'),
  more: $gettext('More'),
  newLine: closed ? $gettext('Draw another area') : $gettext('Draw another segment'),
  simplify: $gettext('Simplify: fewer points, keeping the peaks and the dips'),
  densify: $gettext('Densify: add a point in the middle of each segment'),
  merge: $gettext('Join the segments into one'),
  removeTimes: $gettext('Remove the timestamps of the track'),
  touch: $gettext('Touch mode: a tap adds a point at the centre of the map; a tapped point follows the map'),
  reset: $gettext('Reset the geometry'),
  clear: $gettext('Clear the geometry'),
  // its own context: the Done of the moderation is a status
  done: $gettext('Done', 'map-edit'),
  drawHere: $gettext('Draw here'),
  split: $gettext('Split into two segments here'),
  splitSpan: $gettext('Split: the selection becomes a segment of its own'),
  delete: $gettext('Delete'),
  escape: $gettext('Deselect, stop drawing'),
});

/** The drawing modes, in the order of their menu: [icon, name, what the line does] */
export const drawingModes = ($gettext: Gettext): Record<DrawingMode, [string, string, string]> => ({
  paths: ['route', $gettext('Paths'), $gettext('The line follows the paths of the map')],
  straight: ['ruler', $gettext('Off-trail'), $gettext('A straight line between two points')],
  freehand: ['pen', $gettext('Freehand'), $gettext('The line follows the finger or the mouse')],
});

type Ngettext = (msgid: string, msgidPlural: string, n: number) => string;

/** The title of the button that deletes the selection */
export const deleteTitle = ($gettext: Gettext, $ngettext: Ngettext, count: number) =>
  count > 1
    ? $ngettext('Click to delete the %{n} selected point', 'Click to delete the %{n} selected points', count)
    : $gettext('Click to delete the selected point');

/** What a click (or a tap, in the touch mode) does where the pointer is */
export const editHints = ($gettext: Gettext, touch: boolean): Record<EditAction, string> =>
  touch
    ? {
        freehand: $gettext('Draw with one finger, move the map with two'),
        add: $gettext('Tap anywhere to add a point at the ✛ cross'),
        'add-after': $gettext('Tap anywhere to add a point at the ✛ cross'),
        insert: $gettext('Tap anywhere to add a point at the ✛ cross'),
        select: $gettext('Tap a point to select it and move it'),
        unselect: $gettext('Tap to deselect'),
        delete: $gettext('Ctrl+click to delete the point'),
        move: $gettext('Pan the map to move the point, tap it again to stop'),
        place: $gettext('Tap to place the point at the ✛ cross'),
        rectangle: $gettext('Drag a rectangle over the points to select'),
        idle: $gettext('Tap a point to select it and move it'),
      }
    : {
        freehand: $gettext('Hold the button and draw, click to add a point'),
        add: $gettext('Click to add a point, double-click to stop drawing'),
        'add-after': $gettext('Click to add a point after the selected one'),
        insert: $gettext('Click or drag to add a point on the track'),
        select: $gettext('Click to select the point, drag to move it'),
        unselect: $gettext('Click to deselect'),
        delete: $gettext('Ctrl+click to delete the point'),
        move: $gettext('Pan the map to move the point, tap it again to stop'),
        place: $gettext('Click on the map to place the point'),
        rectangle: $gettext('Drag a rectangle over the points to select'),
        idle: $gettext('Click a point to select it'),
      };
