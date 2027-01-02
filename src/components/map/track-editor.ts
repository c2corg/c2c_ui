// The editor of a geometry on a MapLibre map: the point of a document, its track, or the rings of an area; the tracks
// of the GPS files of /map. Ported from the track editor of eslopemap (app/js/track-edit.js, selection-tools.js).
// In 3D too, on the terrain: the clicks in the sky are ignored.
// No Vue: a map, a geometry in longitude and latitude, and callbacks. Its buttons are the page's (MapEditToolbar.vue).
//
// - click on the map: adds a position at the end of the line drawn (when drawing, or after the position selected when
//   inserting), or places the point of the document when it has none;
// - how the line goes from a position drawn to the next one (`mode`): straight, along the paths (`follow`: a straight
//   line at once, bent when the answer comes), or freehand, where a drag draws and two fingers move the map;
// - drag a position or the point to move it; near a line, between two positions, a dot: drag it to insert one;
// - click a position to select it; Shift, Ctrl or Cmd + click deletes it; Delete or Backspace deletes the selection;
// - rectangle selection: the positions of a line in a rectangle drawn, to delete, split, simplify or densify;
// - Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z or Ctrl + Y: undo, redo (50 steps); Escape: no selection, no drawing;
// - touch mode (a finger): a crosshair at the centre, a tap adds a position there; a tap on a position, and the map
//   panned under it moves it.
// The positions drawn or moved get their elevation from the terrain model, when `elevations` is given.
// While drawing, a label at the end of the preview tells its distance from the last position, its bearing and the
// elevation there (the same `elevations`, so the same terrain tiles as the positions drawn).
import {
  type GeoJSONSource,
  type Map as MapLibreMap,
  type MapMouseEvent,
  type MapTouchEvent,
  Marker,
} from 'maplibre-gl';

import './track-editor.css';

import { bearing, distance } from '@/js/geo/geometry';
import { positionAlong } from '@/js/geo/track-edit/document-geometry';
import {
  addLine,
  type Box,
  deleteSpan,
  deleteVertices,
  densify,
  type Figures,
  linesFigures,
  densifiedLength,
  type EditGeometry,
  EMPTY_GEOMETRY,
  hasTimes,
  insertVertex,
  type Line,
  MAX_DENSIFIED,
  mergeLines,
  minPositions,
  movePoint,
  moveVertex,
  nearestSegment,
  nearestVertex,
  type Position,
  positionsWithoutElevation,
  type ScreenPoint,
  type SegmentHit,
  simplify,
  type Span,
  spanInRectangle,
  spanFigures,
  split,
  type VertexRef,
  withElevations,
  withoutTimes,
} from '@/js/geo/track-edit/track-ops';
import { createUndoStack } from '@/js/geo/track-edit/undo-stack';
import { formatDistance, formatNumber } from '@/js/length-format';

/** How the line goes from a position drawn to the next one */
export type DrawingMode = 'paths' | 'straight' | 'freehand';

/** The way from a place to another ([longitude, latitude] positions, both ends included), or null when there is none */
export type Follow = (from: number[], to: number[], signal: AbortSignal) => Promise<number[][] | null>;

/** What a click (or a tap, in the touch mode) does where the pointer is: the hint of the page */
export type EditAction =
  | 'freehand'
  | 'add'
  | 'add-after'
  | 'insert'
  | 'select'
  | 'unselect'
  | 'delete'
  | 'move'
  | 'place'
  | 'rectangle'
  | 'idle';

export type Selection = { kind: 'vertex'; vertex: VertexRef } | { kind: 'span'; span: Span } | { kind: 'point' } | null;

export type TrackEditorState = {
  canUndo: boolean;
  canRedo: boolean;
  /** A click adds a position at the end of the line */
  drawing: boolean;
  /** How the line goes to the next position drawn */
  mode: DrawingMode;
  /** The way to a position drawn is being looked for */
  following: boolean;
  /** A click adds a position after the one selected */
  inserting: boolean;
  rectangle: boolean;
  /** The crosshair of the touch mode */
  touch: boolean;
  /** A position follows the map panned (touch mode) */
  moving: boolean;
  /** A click anywhere on the map is for the editor; else only one on a position or on the point (takesClick) */
  busy: boolean;
  selection: 'vertex' | 'span' | 'point' | null;
  /** The positions selected, and their length (m) */
  selectionCount: number;
  /** The figures of the span selected, else of all the lines */
  figures: Figures;
  /** The positions of all the lines */
  positions: number;
  canSplit: boolean;
  canMerge: boolean;
  hasTimes: boolean;
  /** No line, no point */
  empty: boolean;
  lines: number;
  closed: boolean;
  /** Nothing with a mouse out of the map */
  action: EditAction | null;
};

// the middle of the first line of a geometry, if it has one
const middleOf = (geometry: EditGeometry) => {
  const line = geometry.lines.find((positions) => positions.length > 1);
  return line ? positionAlong(line, 0.5).slice(0, 2) : null;
};

export type TrackEditorOptions = {
  /** The point of the document can be placed and moved */
  pointEditable?: boolean;
  /** The point is placed and moved, never deleted: the document always has one (the georef of an outing) */
  pointRequired?: boolean;
  /** The lines (or rings) can be drawn and changed */
  linesEditable?: boolean;
  /** The touch mode, at first */
  touch?: boolean;
  /** The colour of the lines */
  color?: string;
  /** A layer of the map its lines go under; its points are added on top of all */
  linesBefore?: string;
  /** The elevations of positions (NaN where unknown), from the terrain model */
  elevations?: (lngLats: [number, number][]) => Promise<ArrayLike<number>>;
  /** How the line goes to the next position drawn, at first (straight by default) */
  mode?: DrawingMode;
  /** The modes that look for a way, and how */
  follow?: Partial<Record<DrawingMode, Follow>>;
  /** After each change (not during a drag), and when elevations or a way come */
  onChange?: (geometry: EditGeometry) => void;
  onState?: (state: TrackEditorState) => void;
  /** The language of the numbers of the label drawn near the preview (distance, bearing, elevation) */
  language?: string;
  /** The titles of what the editor shows on the map */
  texts?: { drawHere?: string; tooManyPositions?: string; noPath?: string };
  /** Something the user must be told (an action that was not done) */
  onNotice?: (message: string) => void;
};

// the positions of a track drawn as dots at most (more are drawn only at the ends of the lines)
const VERTEX_BUDGET = 3000;

type VerticesArea = { key: number; mode: 'all' | 'box' | 'ends'; box?: Box };

const inBox = ([lon, lat]: number[], [west, south, east, north]: Box) =>
  lon >= west && lon <= east && lat >= south && lat <= north;
const boxContains = (outer: Box, inner: Box) =>
  inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];

// a way looked for, between two positions next to each other. `path`: undefined until the answer, null without a way
type Leg = { from: number[]; to: number[]; request: { path?: number[][] | null; told?: boolean } };

// the ways looked for are those of the geometry: an undo or a redo gives them back to it, whose answer may have come since
type Snapshot = { geometry: EditGeometry; selection: Selection; legs: Leg[] };

const SOURCES = [
  'edit-areas',
  'edit-lines',
  'edit-preview',
  'edit-selection',
  'edit-vertices',
  'edit-point',
  'edit-hover',
];
export const EDITOR_LAYER_IDS = [
  'edit-areas',
  'edit-casing',
  'edit-lines',
  'edit-preview',
  'edit-selection',
  'edit-vertices',
  'edit-point',
  'edit-hover',
];

// how far from a position or a line the pointer still hits it, in pixels
const VERTEX_TOLERANCE = 10;
const TOUCH_VERTEX_TOLERANCE = 20;
const SEGMENT_TOLERANCE = 12;
// in a tilted view, how far a point of the screen may come back from the ground it was taken for: further, it is the sky
const GROUND_TOLERANCE = 20;
// closer than this, two positions are joined by a straight line (metres)
const MIN_FOLLOWED = 10;
// a position drawn goes to the end of the way found, unless it is further than this from it (metres): it is off the path
const SNAP_DISTANCE = 100;
// how far the pointer goes before a press is a freehand line and not a click, and the detail kept of that line, in pixels
const FREEHAND_START = 5;
const FREEHAND_DETAIL = 2;
const CASING_COLOR = '#2c3e50';
const SELECTION_COLOR = '#3e8ed0';

const EMPTY = { type: 'FeatureCollection' as const, features: [] };

export const isTouchDevice = () =>
  typeof window !== 'undefined' && ('ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0);

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable);

export class TrackEditor {
  private map: MapLibreMap;
  private options: TrackEditorOptions;
  private geometry: EditGeometry = EMPTY_GEOMETRY;
  private selection: Selection = null;
  private history = createUndoStack<Snapshot>();
  private drawing = false;
  private inserting = false;
  private rectangle = false;
  private touch: boolean;
  private mode: DrawingMode;
  private legs: Leg[] = [];
  private abort = new AbortController();
  // a freehand line, from pointerdown to pointerup
  private stroke: {
    pointer: number;
    start: ScreenPoint;
    before: EditGeometry;
    points: number[][];
    moved: boolean;
  } | null = null;
  private destroyed = false;
  // the keys act on the editor after a click in the map, until a click elsewhere
  private focused = false;

  // a drag of a position or of the point, from mousedown (or touchstart) to mouseup
  private drag: { target: VertexRef | 'point'; before: Snapshot; moved: boolean } | null = null;
  private suppressClick = false;
  // the dot where a position can be inserted
  private hover: SegmentHit | null = null;
  private pointer: { lng: number; lat: number } | null = null;
  // what is under the mouse, and whether Shift, Ctrl or Cmd is held: what a click would do
  private pointed: { on: 'vertex' | 'point' | 'segment' | 'map'; vertex?: VertexRef } | null = null;
  private modifier = false;
  private pointerPoint: ScreenPoint | null = null;
  private emittedAction: EditAction | null = null;
  // touch mode: the position following the map, where it stays on the screen
  private moving: { vertex: VertexRef; screen: ScreenPoint; before: Snapshot; moved: boolean } | null = null;
  // rectangle selection
  private rectangleStart: { x: number; y: number } | null = null;
  private rectangleElement: HTMLElement;
  private crosshairElement: HTMLElement;
  private insertMarker: Marker | null = null;
  // the label of the preview: where it is, and its elevation (null until known; the latest request only is kept)
  private labelMarker: Marker | null = null;
  private labelAt = '';
  private labelElevation: number | null = null;
  // the segment the label shows: the one of the last render, not the one of the request (an undo changes it)
  private labelSegment: number[][] | null = null;
  private labelRequest = 0;
  private frame = 0;
  // what the sources show, to set them again only when it changes
  private rendered = new Map<string, unknown[]>();
  private verticesView: { geometry: EditGeometry; zoom: number; area: VerticesArea } | null = null;
  private verticesViews = 0;
  // the positions whose elevation was asked: not asked again
  private asked = new WeakSet<Position>();
  // the elevations found, by position: the history gives them back to the positions it restores
  private elevationsFound = new Map<Position, number>();
  // found while a position is dragged: published once it is dropped, not with its preview
  private elevationsWaiting = new Map<Position, number>();
  private doubleClickZoom: boolean;
  // a tap then a drag zooms: not while the map is panned to aim at the next position
  private tapDragZoom?: { enable(): void; disable(): void; isEnabled(): boolean };

  constructor(map: MapLibreMap, options: TrackEditorOptions = {}) {
    this.map = map;
    this.options = { pointEditable: false, linesEditable: true, ...options };
    this.touch = options.touch ?? isTouchDevice();
    this.mode = options.mode ?? 'straight';
    const container = map.getContainer();
    this.rectangleElement = document.createElement('div');
    this.rectangleElement.className = 'track-editor-rectangle';
    this.crosshairElement = document.createElement('div');
    this.crosshairElement.className = 'track-editor-crosshair';
    container.append(this.rectangleElement, this.crosshairElement);
    this.addLayers();

    map.on('click', this.onClick);
    map.on('dblclick', this.onDoubleClick);
    map.on('mousedown', this.onMouseDown);
    map.on('mousemove', this.onMouseMove);
    map.on('mouseout', this.onMouseOut);
    map.on('touchstart', this.onTouchStart);
    map.on('touchmove', this.onTouchMove);
    map.on('touchend', this.onTouchEnd);
    map.on('move', this.onMove);
    map.on('moveend', this.onMoveEnd);
    window.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerdown', this.onDocumentPointerDown, true);
    container.addEventListener('pointerdown', this.onRectanglePointerDown, true);
    container.addEventListener('pointerdown', this.onFreehandPointerDown, true);
    window.addEventListener('pointermove', this.onFreehandPointerMove);
    window.addEventListener('pointerup', this.onFreehandPointerUp);
    window.addEventListener('pointercancel', this.onFreehandPointerCancel);
    window.addEventListener('pointermove', this.onRectanglePointerMove);
    window.addEventListener('pointerup', this.onRectanglePointerUp);
    window.addEventListener('pointercancel', this.onRectanglePointerCancel);
    container.addEventListener('contextmenu', this.onContextMenu);
    this.doubleClickZoom = map.doubleClickZoom?.isEnabled() ?? false;
    map.doubleClickZoom?.disable();
    this.tapDragZoom = (map.touchZoomRotate as unknown as { _tapDragZoom?: TrackEditor['tapDragZoom'] })?._tapDragZoom;
    if (!this.tapDragZoom?.isEnabled()) this.tapDragZoom = undefined;
    this.tapDragZoom?.disable();
    this.render();
    this.emitState();
  }

  // --- what the page asks ---

  /** A new geometry: the history starts again, or this one is a step of it (`undoable`) */
  setGeometry(geometry: EditGeometry, { undoable = false } = {}) {
    // a drag in progress has a target of the geometry replaced
    this.cancelDrag();
    this.cancelStroke();
    if (undoable) this.history.push(this.snapshot());
    else {
      this.history.clear();
      this.elevationsFound.clear();
      this.elevationsWaiting.clear();
    }
    const hadLines = this.geometry.lines.some((line) => line.length);
    this.geometry = geometry;
    this.legs = [];
    this.selection = null;
    this.inserting = false;
    this.stopMoving(false);
    // nothing yet: drawing it
    if (!undoable) this.drawing = !!this.options.linesEditable && !geometry.lines.some((line) => line.length);
    // a track given by the page (a GPS file) to a document with none is there to see, not to go on drawing (a change of
    // its point only, from the coordinate boxes, leaves the drawing as it is)
    else if (!hadLines && geometry.lines.some((line) => line.length)) this.drawing = false;
    this.render();
    this.emitState();
    this.askElevations();
  }

  getGeometry() {
    return this.geometry;
  }

  /** What can be edited, and the colour of the lines */
  setOptions(options: Pick<TrackEditorOptions, 'pointEditable' | 'pointRequired' | 'linesEditable' | 'color'>) {
    Object.assign(this.options, options);
    if (!this.options.linesEditable) {
      this.drawing = false;
      this.inserting = false;
    }
    if (options.color) this.map.setPaintProperty?.('edit-lines', 'line-color', options.color);
    this.render();
    this.emitState();
  }

  get state(): TrackEditorState {
    const span = this.selectedSpan();
    const closed = !!this.geometry.polygons;
    return {
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      drawing: this.drawing,
      mode: this.mode,
      following: this.legs.length > 0,
      inserting: this.inserting,
      rectangle: this.rectangle,
      touch: this.touch,
      moving: !!this.moving,
      busy: this.busy,
      selection: this.selection?.kind ?? null,
      selectionCount: span ? span.end - span.start + 1 : this.selection ? 1 : 0,
      figures: span ? spanFigures(this.geometry, span) : this.linesFigures(),
      positions: this.linesFigures().count,
      canSplit: !!span && !!split(this.geometry, span),
      canMerge: !closed && this.geometry.lines.filter((line) => line.length).length > 1,
      hasTimes: hasTimes(this.geometry),
      empty: !this.geometry.point && !this.geometry.lines.some((line) => line.length),
      lines: this.geometry.lines.filter((line) => line.length).length,
      closed,
      action: this.action(),
    };
  }

  // a click on the map places the point of the document: it can be, and there is none yet. The georef of an outing
  // (required) waits while a track is drawn: it comes with it, at its middle, and is placed once the drawing ends
  private get placingPoint() {
    const drawingLines = (this.drawing || this.inserting) && !!this.options.linesEditable;
    return !!this.options.pointEditable && !this.geometry.point && !(this.options.pointRequired && drawingLines);
  }

  private get busy() {
    return this.drawing || this.inserting || this.rectangle || this.placingPoint || !!this.moving || !!this.selection;
  }

  /** Whether a click there is for the editor, asked before it handles the click */
  takesClick(point: ScreenPoint) {
    return this.busy || this.suppressClick || !!this.vertexAt(point) || this.pointAt(point);
  }

  private action(): EditAction | null {
    // the mouse out of the map: no hint
    if (this.rectangle) return this.touch || this.pointed ? 'rectangle' : null;
    // whatever is under the pointer, even with a finger
    if (this.freehand) return this.touch || this.pointed ? 'freehand' : null;
    const placing = this.placingPoint;
    const idle = this.geometry.lines.some((line) => line.length) ? 'idle' : null;
    if (this.touch) {
      if (this.moving) return 'move';
      if (placing) return 'place';
      return this.drawing ? 'add' : this.inserting ? 'add-after' : idle;
    }
    const pointed = this.pointed;
    if (!pointed) return null;
    if (pointed.on === 'vertex' || pointed.on === 'point') {
      const selection = this.selection;
      const selected =
        pointed.on === 'point'
          ? selection?.kind === 'point'
          : selection?.kind === 'vertex' && sameVertex(selection.vertex, pointed.vertex!);
      return this.modifier ? 'delete' : selected ? 'unselect' : 'select';
    }
    // Shift, Ctrl or Cmd + click elsewhere does nothing
    if (this.modifier) return null;
    if (pointed.on === 'segment') return 'insert';
    if (placing) return 'place';
    if (this.drawing) return 'add';
    if (this.inserting) return 'add-after';
    return this.selection ? 'unselect' : idle;
  }

  // drawing and the rectangle selection are exclusive: one turned on turns the other off
  setDrawing(drawing: boolean) {
    this.drawing = drawing && !!this.options.linesEditable;
    if (this.drawing) {
      this.inserting = false;
      this.selection = null;
      this.rectangle = false;
      this.cancelRectangle();
    } else this.cancelStroke();
    this.clearHover();
    this.render();
    this.emitState();
  }

  /** How the line goes to the next positions drawn: it is to draw them */
  setMode(mode: DrawingMode) {
    this.mode = mode;
    this.cancelStroke();
    this.stopMoving(true);
    this.setDrawing(true);
  }

  // a drag draws the line
  private get freehand() {
    return this.mode === 'freehand' && this.drawing && !this.placingPoint;
  }

  setTouchMode(touch: boolean) {
    this.touch = touch;
    this.stopMoving(true);
    this.render();
    this.emitState();
  }

  setRectangleMode(rectangle: boolean) {
    this.rectangle = rectangle;
    this.cancelRectangle();
    // the mouse is on the button: the next move over the map says what is under it
    this.pointed = null;
    this.pointerPoint = null;
    if (rectangle) {
      // no more dashed line to the next position, nor crosshair
      this.drawing = false;
      this.inserting = false;
      this.cancelStroke();
      this.stopMoving(true);
    }
    this.render();
    this.emitState();
  }

  // a rectangle being drawn, given up (Escape, the pointer cancelled): the map pans again
  private cancelRectangle() {
    if (this.rectangleStart) this.map.dragPan?.enable();
    this.rectangleStart = null;
    this.rectangleElement.style.display = 'none';
  }

  /**
   * What the pointer is doing, ended before the camera is changed under it (2D to 3D and back): the position moved with
   * the map stays where it is, the rectangle being drawn is given up
   */
  interrupt() {
    this.stopMoving(true);
    this.cancelRectangle();
    this.cancelStroke();
    this.clearHover();
    this.pointer = null;
    this.pointerPoint = null;
    this.pointed = null;
    this.pointerChanged();
  }

  undo() {
    // before the snapshot: a line being drawn is not part of it
    this.cancelStroke();
    const snapshot = this.history.undo(this.snapshot());
    if (snapshot) this.restore(snapshot);
  }

  redo() {
    // before the snapshot: a line being drawn is not part of it
    this.cancelStroke();
    const snapshot = this.history.redo(this.snapshot());
    if (snapshot) this.restore(snapshot);
  }

  /** Inserting after the position selected, or no longer */
  toggleInserting() {
    if (this.selection?.kind !== 'vertex' && !this.inserting) return;
    this.inserting = !this.inserting;
    if (this.inserting) {
      this.drawing = false;
      this.rectangle = false;
      // the position no longer follows the map (touch mode): the next tap adds one after it
      this.stopMoving(true);
    }
    this.render();
    this.emitState();
  }

  /** The selection deleted; without one, while drawing, the last position drawn */
  deleteSelection() {
    const selection = this.selection;
    if (selection?.kind === 'span') {
      this.change(deleteSpan(this.geometry, selection.span), null);
    } else if (selection?.kind === 'vertex') {
      this.deleteVertex(selection.vertex);
    } else if (selection?.kind === 'point') {
      this.deletePoint();
    } else if (this.drawing) {
      const line = this.geometry.lines.length - 1;
      const positions = this.geometry.lines[line];
      if (positions?.length) this.deleteVertex({ line, index: positions.length - 1 });
    }
  }

  splitSelection() {
    const span = this.selectedSpan();
    const changed = span && split(this.geometry, span);
    if (changed) this.change(changed, null);
  }

  /** The span selected simplified, or all the lines */
  simplifySelection(tolerance?: number) {
    this.changeSpans((geometry, span) => simplify(geometry, span, tolerance));
  }

  /** A position added in the middle of each segment of the span selected, or of all the lines */
  densifySelection() {
    // the whole result is counted first: too many positions would freeze the page
    const spans = this.selectedSpan()
      ? [this.selectedSpan()!]
      : this.geometry.lines.flatMap((line, i) =>
          line.length > 1 ? [{ line: i, start: 0, end: line.length - 1 }] : []
        );
    const total = spans.reduce((sum, span) => sum + densifiedLength(span), 0);
    if (total > MAX_DENSIFIED) {
      this.options.onNotice?.(this.options.texts?.tooManyPositions ?? 'Too many points');
      return;
    }
    this.changeSpans(densify);
  }

  /** The lines joined in one */
  mergeLines() {
    const merged = mergeLines(this.geometry);
    if (merged) this.change(merged, null);
  }

  /** The next positions drawn start a new line (a new polygon of an area) */
  newLine() {
    if (!this.options.linesEditable) return;
    const last = this.geometry.lines[this.geometry.lines.length - 1];
    if (!last || last.length) this.change(addLine(this.geometry), null);
    this.setDrawing(true);
  }

  removeTimes() {
    if (hasTimes(this.geometry)) this.change(withoutTimes(this.geometry), this.selection);
  }

  private deletePoint() {
    if (!this.options.pointRequired) this.change({ ...this.geometry, point: null }, null);
  }

  /** No point, no line */
  clear() {
    const geometry = { ...EMPTY_GEOMETRY, ...(this.geometry.polygons ? { polygons: [] } : {}) };
    this.change(
      this.options.pointEditable && !this.options.pointRequired
        ? geometry
        : { ...geometry, point: this.geometry.point },
      null
    );
    this.setDrawing(true);
  }

  select(selection: Selection) {
    this.selection = selection;
    if (selection?.kind !== 'vertex') this.inserting = false;
    this.render();
    this.emitState();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.abort.abort();
    const map = this.map;
    map.off('click', this.onClick);
    map.off('dblclick', this.onDoubleClick);
    map.off('mousedown', this.onMouseDown);
    map.off('mousemove', this.onMouseMove);
    map.off('mouseout', this.onMouseOut);
    map.off('touchstart', this.onTouchStart);
    map.off('touchmove', this.onTouchMove);
    map.off('touchend', this.onTouchEnd);
    map.off('move', this.onMove);
    map.off('moveend', this.onMoveEnd);
    window.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerdown', this.onDocumentPointerDown, true);
    const container = map.getContainer();
    container.removeEventListener('pointerdown', this.onRectanglePointerDown, true);
    container.removeEventListener('pointerdown', this.onFreehandPointerDown, true);
    window.removeEventListener('pointermove', this.onFreehandPointerMove);
    window.removeEventListener('pointerup', this.onFreehandPointerUp);
    window.removeEventListener('pointercancel', this.onFreehandPointerCancel);
    window.removeEventListener('pointermove', this.onRectanglePointerMove);
    window.removeEventListener('pointerup', this.onRectanglePointerUp);
    window.removeEventListener('pointercancel', this.onRectanglePointerCancel);
    container.removeEventListener('contextmenu', this.onContextMenu);
    cancelAnimationFrame(this.frame);
    this.insertMarker?.remove();
    this.labelMarker?.remove();
    this.rectangleElement.remove();
    this.crosshairElement.remove();
    map.dragPan?.enable();
    if (this.doubleClickZoom) map.doubleClickZoom?.enable();
    this.tapDragZoom?.enable();
    // the map may be gone already (the page left)
    try {
      [...EDITOR_LAYER_IDS].reverse().forEach((id) => map.getLayer(id) && map.removeLayer(id));
      SOURCES.forEach((id) => map.getSource(id) && map.removeSource(id));
    } catch {
      // removed with the map
    }
    this.setCursor('');
  }

  // --- changes ---

  private snapshot(): Snapshot {
    return { geometry: this.geometry, selection: this.selection, legs: this.legs };
  }

  private restore({ geometry, selection, legs }: Snapshot) {
    this.cancelDrag();
    this.cancelStroke();
    this.clearHover();
    this.elevationsWaiting.forEach((elevation, position) => this.elevationsFound.set(position, elevation));
    this.elevationsWaiting.clear();
    // the elevations found since: the same geometry, completed (not a step of the history)
    this.geometry = withElevations(geometry, this.elevationsFound);
    this.legs = legs;
    this.selection = selection;
    // the ways found since, as well
    this.applyLegs();
    this.inserting = this.inserting && selection?.kind === 'vertex';
    this.stopMoving(false);
    this.locate();
    this.render();
    this.emitState();
    this.options.onChange?.(this.geometry);
    this.askElevations();
  }

  /** A step of the history: the geometry changed, and the selection after it */
  private change(geometry: EditGeometry, selection: Selection, before = this.snapshot()) {
    if (geometry === before.geometry && selection === before.selection) return;
    // an edit that is not the move's own ends it: its position may be gone
    if (this.moving && before !== this.moving.before) this.moving = null;
    this.cancelDrag();
    this.clearHover();
    this.history.push(before);
    this.geometry = this.withMiddlePoint(before.geometry, geometry);
    this.selection = selection;
    if (selection?.kind !== 'vertex') this.inserting = false;
    // the ways of the segments that are gone: not for a segment drawn later at the same place
    this.legs = this.legs.filter((leg) => this.findLeg(leg));
    this.locate();
    this.render();
    this.emitState();
    this.options.onChange?.(this.geometry);
    this.askElevations();
    // those found while a position was dragged, if the drag was given up for this change
    this.applyElevations();
    this.publishLegs();
  }

  /**
   * The point of a document that always has one (the georef of an outing) is the middle of its track, until it is put
   * somewhere else: it appears with the track, and follows it while it is where the middle was. In the same step of the
   * history
   */
  private withMiddlePoint(before: EditGeometry, geometry: EditGeometry): EditGeometry {
    if (!this.options.pointRequired || geometry.lines === before.lines || geometry.polygons) return geometry;
    const middle = middleOf(geometry);
    if (!middle) return geometry;
    const previous = middleOf(before);
    const there = geometry.point && previous && geometry.point[0] === previous[0] && geometry.point[1] === previous[1];
    return !geometry.point || there ? { ...geometry, point: middle } : geometry;
  }

  private changeSpans(operation: (geometry: EditGeometry, span: Span) => EditGeometry) {
    const span = this.selectedSpan();
    if (span) {
      const before = this.geometry.lines[span.line].length;
      const changed = operation(this.geometry, span);
      const after = changed.lines[span.line].length;
      // the same span, with its new positions
      this.change(changed, { kind: 'span', span: { ...span, end: span.end + after - before } });
      return;
    }
    let geometry = this.geometry;
    geometry.lines.forEach((line, i) => {
      if (line.length > 1) geometry = operation(geometry, { line: i, start: 0, end: line.length - 1 });
    });
    this.change(geometry, null);
  }

  private deleteVertex(vertex: VertexRef) {
    const geometry = deleteVertices(this.geometry, [vertex]);
    // a position was selected: the one before it is, on the same line, if the line is still there
    const lineKept = geometry.lines.length === this.geometry.lines.length;
    const selection: Selection =
      this.selection && lineKept
        ? { kind: 'vertex', vertex: { line: vertex.line, index: Math.max(0, vertex.index - 1) } }
        : null;
    const inserting = this.inserting;
    this.change(geometry, selection);
    this.inserting = inserting && !!selection;
    this.render();
    this.emitState();
  }

  // computed again only when the geometry changed (the state is emitted as the mouse moves)
  private figuresCache: { geometry: EditGeometry; figures: Figures } | null = null;
  private linesFigures() {
    if (this.figuresCache?.geometry !== this.geometry) {
      this.figuresCache = { geometry: this.geometry, figures: linesFigures(this.geometry) };
    }
    return this.figuresCache.figures;
  }

  private selectedSpan(): Span | null {
    const selection = this.selection;
    if (selection?.kind === 'span') return selection.span;
    if (selection?.kind === 'vertex') {
      const { line, index } = selection.vertex;
      return { line, start: index, end: index };
    }
    return null;
  }

  // the elevations of the positions drawn or moved, from the terrain model
  private askElevations() {
    const elevations = this.options.elevations;
    if (!elevations) return;
    const positions = positionsWithoutElevation(this.geometry).filter((position) => !this.asked.has(position));
    if (!positions.length) return;
    positions.forEach((position) => this.asked.add(position));
    elevations(positions.map(([lon, lat]) => [lon, lat])).then(
      (values) => {
        if (this.destroyed) return;
        positions.forEach((position, i) => {
          if (Number.isFinite(values[i])) this.elevationsWaiting.set(position, values[i]);
        });
        this.applyElevations();
      },
      () => undefined
    );
  }

  // the elevations found, but not while a position is dragged: its preview would be published with them
  private applyElevations() {
    if (this.drag?.moved || this.moving?.moved || this.stroke || !this.elevationsWaiting.size) return;
    const found = this.elevationsWaiting;
    this.elevationsWaiting = new Map();
    found.forEach((elevation, position) => this.elevationsFound.set(position, elevation));
    const geometry = withElevations(this.geometry, found);
    if (geometry === this.geometry) return;
    // not a step of the history: the same geometry, completed
    this.geometry = geometry;
    this.render();
    // the climbs and descents shown change
    this.emitState();
    this.options.onChange?.(geometry);
  }

  // --- the pointer ---

  private tolerance() {
    return this.touch ? TOUCH_VERTEX_TOLERANCE : VERTEX_TOLERANCE;
  }

  // the box around a point of the screen, in degrees: what may be hit there, before it is measured on the screen
  private boxAround(point: ScreenPoint, tolerance: number): Box {
    // tilted, the ground under a few pixels is not flat: wider. With a corner in the sky, no box
    const tilted = this.tilted();
    const margin = tilted ? 2 * tolerance : tolerance;
    const box = this.screenBox(point.x - margin, point.y - margin, point.x + margin, point.y + margin);
    return box ?? [-Infinity, -Infinity, Infinity, Infinity];
  }

  // the box in degrees of a rectangle of the screen, by its four corners (the map may be rotated); null when one of
  // them is in the sky
  private screenBox(left: number, top: number, right: number, bottom: number): Box | null {
    const corners: ScreenPoint[] = [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
    ];
    const ground = corners.map((corner) => this.map.unproject([corner.x, corner.y]));
    if (!corners.every((corner, i) => this.onGround(corner, ground[i]))) return null;
    const lngs = ground.map(({ lng }) => lng);
    const lats = ground.map(({ lat }) => lat);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  }

  // the ground in view. Tilted, the bounds of the map reach the horizon: the lower two thirds of the screen instead
  private viewBox(): Box {
    if (this.tilted()) {
      const { clientWidth, clientHeight } = this.map.getContainer();
      const box = this.screenBox(0, clientHeight / 3, clientWidth, clientHeight);
      if (box) return box;
    }
    const bounds = this.map.getBounds();
    return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
  }

  private project = ([lng, lat]: [number, number]) => {
    const { x, y } = this.map.project([lng, lat]);
    return { x, y };
  };

  private vertexAt(point: ScreenPoint, tolerance = this.tolerance()): VertexRef | null {
    if (!this.options.linesEditable) return null;
    return nearestVertex(this.geometry, point, this.project, tolerance, this.boxAround(point, tolerance));
  }

  private pointAt(point: ScreenPoint, tolerance = this.tolerance()): boolean {
    const documentPoint = this.geometry.point;
    if (!this.options.pointEditable || !documentPoint) return false;
    const p = this.project([documentPoint[0], documentPoint[1]]);
    return Math.hypot(p.x - point.x, p.y - point.y) <= tolerance;
  }

  private segmentAt(point: ScreenPoint): SegmentHit | null {
    if (!this.options.linesEditable) return null;
    return nearestSegment(
      this.geometry,
      point,
      this.project,
      SEGMENT_TOLERANCE,
      this.boxAround(point, SEGMENT_TOLERANCE)
    );
  }

  // where a position is added: after the one selected when inserting, else at the end of the last line
  private addAt(lngLat: number[]) {
    const selection = this.selection;
    if (this.inserting && selection?.kind === 'vertex') {
      const { line, index } = selection.vertex;
      const vertex = { line, index: index + 1 };
      this.change(insertVertex(this.geometry, line, index + 1, lngLat), { kind: 'vertex', vertex });
      this.inserting = true;
      this.render();
      this.emitState();
      return;
    }
    let geometry = this.geometry;
    if (!geometry.lines.length) geometry = addLine(geometry);
    const line = geometry.lines.length - 1;
    const last = geometry.lines[line].at(-1);
    this.change(insertVertex(geometry, line, geometry.lines[line].length, lngLat), null);
    if (last) this.follow(last, lngLat);
  }

  // --- the ways ---

  /** Looks for the way between the two last positions drawn, in the modes that have one */
  private follow(from: number[], to: number[]) {
    const follow = this.options.follow?.[this.mode];
    if (!follow || this.geometry.polygons || distance(from, to) < MIN_FOLLOWED) return;
    const request: Leg['request'] = {};
    this.legs = [...this.legs, { from: from.slice(0, 2), to: to.slice(0, 2), request }];
    this.emitState();
    follow(from.slice(0, 2), to.slice(0, 2), this.abort.signal)
      .catch(() => null)
      .then((path) => {
        if (this.destroyed) return;
        request.path = path && path.length > 1 ? path : null;
        // undone since: the way waits for a redo
        if (!this.legs.some((leg) => leg.request === request)) return;
        this.publishLegs();
      });
  }

  // the ways found, and the page told: not a step of the history, the geometry completed as with the elevations
  private publishLegs() {
    // not while a position is moved: its preview would be published, and its index changed. It is called again after it
    if (this.drag || this.moving || this.stroke) return;
    if (!this.legs.some((leg) => leg.request.path !== undefined)) return;
    const geometry = this.geometry;
    this.applyLegs();
    this.locate();
    this.render();
    this.emitState();
    if (this.geometry === geometry) return;
    this.options.onChange?.(this.geometry);
    this.askElevations();
  }

  // the segment of a way: [line, index of its first position]
  private findLeg({ from, to }: Leg): [number, number] | null {
    const same = (a: number[] | undefined, b: number[]) => !!a && a[0] === b[0] && a[1] === b[1];
    for (const [line, positions] of this.geometry.lines.entries()) {
      const index = positions.findIndex((position, i) => same(position, from) && same(positions[i + 1], to));
      if (index >= 0) return [line, index];
    }
    return null;
  }

  // the line bent along the ways whose answer came. A way whose ends are no longer next to each other (one was moved or
  // deleted, a position was put between them) is dropped
  private applyLegs() {
    const same = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1];
    while (true) {
      const leg = this.legs.find(({ request }) => request.path !== undefined);
      if (!leg) return;
      this.legs = this.legs.filter((other) => other !== leg);
      const path = leg.request.path;
      const found = this.findLeg(leg);
      if (!found) continue;
      if (!path) {
        // here and not when the answer comes: a way undone by then is told once a redo brings it back
        if (!leg.request.told && this.options.texts?.noPath) this.options.onNotice?.(this.options.texts.noPath);
        leg.request.told = true;
        continue;
      }
      const [line, index] = found;
      const positions = this.geometry.lines[line];
      const added = path.map(([lon, lat]) => [lon, lat, NaN, NaN]);
      // the ends go on the path: the first position drawn, and each last one. The ones between are already there
      const [first, last] = [added[0], added.at(-1)!];
      const start = index === 0 && distance(first, leg.from) <= SNAP_DISTANCE ? [] : [positions[index]];
      const snapped = distance(last, leg.to) <= SNAP_DISTANCE;
      if (start.length && distance(first, leg.from) < 1) added.shift();
      const end = snapped ? [] : [positions[index + 1]];
      // the way to the next position, found first, starts where this one ends: one position for both
      const next = positions[index + 2];
      if (snapped && next && distance(last, next) < 1) added.pop();
      const lines = [...this.geometry.lines];
      lines[line] = [...positions.slice(0, index), ...start, ...added, ...end, ...positions.slice(index + 2)];
      this.geometry = this.withMiddlePoint(this.geometry, { ...this.geometry, lines });
      // the next way starts from where the position went
      if (snapped) {
        this.legs = this.legs.map((other) => (same(other.from, leg.to) ? { ...other, from: last.slice(0, 2) } : other));
      }
      // the indexes changed
      this.selection = this.selection?.kind === 'point' ? this.selection : null;
      this.inserting = false;
    }
  }

  // --- freehand ---

  private onFreehandPointerDown = (event: PointerEvent) => {
    // a second finger: the map is moved, not drawn on
    if (this.stroke) {
      this.cancelStroke();
      return;
    }
    if (!this.freehand || this.destroyed || event.button !== 0 || !event.isPrimary) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || (event.target as Element).closest('button')) return;
    const start = this.containerPoint(event);
    this.stroke = { pointer: event.pointerId, start, before: this.geometry, points: [], moved: false };
    // before MapLibre has the press
    this.map.dragPan?.disable();
  };

  private containerPoint(event: PointerEvent): ScreenPoint {
    const rect = this.map.getContainer().getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private onFreehandPointerMove = (event: PointerEvent) => {
    const stroke = this.stroke;
    if (!stroke || event.pointerId !== stroke.pointer) return;
    const point = this.containerPoint(event);
    if (!stroke.moved && Math.hypot(point.x - stroke.start.x, point.y - stroke.start.y) < FREEHAND_START) return;
    for (const at of stroke.moved ? [point] : [stroke.start, point]) {
      const lngLat = this.map.unproject([at.x, at.y]);
      if (this.onGround(at, lngLat)) stroke.points.push([lngLat.lng, lngLat.lat, NaN, NaN]);
    }
    stroke.moved = true;
    this.geometry = this.withStroke(stroke.before, stroke.points);
    this.scheduleRender();
  };

  // the line drawn at the end of the last one
  private withStroke(geometry: EditGeometry, points: number[][]): EditGeometry {
    const lines = geometry.lines.length ? geometry.lines : addLine(geometry).lines;
    return { ...geometry, lines: [...lines.slice(0, -1), [...lines.at(-1)!, ...points]] };
  }

  private onFreehandPointerUp = (event: PointerEvent) => {
    const stroke = this.stroke;
    if (!stroke || event.pointerId !== stroke.pointer) return;
    this.cancelStroke();
    // a click: it adds a position (the click that follows does it)
    if (!stroke.moved) return;
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 0);
    if (!stroke.points.length) return;
    const drawn = this.withStroke(this.geometry, stroke.points);
    const line = drawn.lines.length - 1;
    const end = drawn.lines[line].length - 1;
    const { x, y } = stroke.start;
    const [a, b] = [this.map.unproject([x, y]), this.map.unproject([x + FREEHAND_DETAIL, y])];
    const detail = Math.max(1, distance([a.lng, a.lat], [b.lng, b.lat]));
    const span = { line, start: end - stroke.points.length + 1, end };
    this.change(simplify(drawn, span, detail), null);
  };

  private onFreehandPointerCancel = () => this.cancelStroke();

  // the line being drawn, given up: the geometry as it was before it, and the map pans again
  private cancelStroke() {
    if (!this.stroke) return;
    this.geometry = this.stroke.before;
    this.stroke = null;
    this.map.dragPan?.enable();
    this.scheduleRender();
    // the answers that came meanwhile
    this.applyElevations();
    this.publishLegs();
  }

  private inactive() {
    return this.destroyed || this.rectangle;
  }

  private onClick = (event: MapMouseEvent) => {
    if (this.inactive()) return;
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const original = event.originalEvent as MouseEvent;
    const vertex = this.vertexAt(event.point);
    // Shift, Ctrl, Cmd: delete
    if (original && (original.shiftKey || original.ctrlKey || original.metaKey)) {
      if (vertex) this.deleteVertex(vertex);
      else if (this.pointAt(event.point)) this.deletePoint();
      return;
    }
    // where the finger is: there is no crosshair
    if (this.freehand) {
      if (this.onGround(event.point, event.lngLat)) this.addAt([event.lngLat.lng, event.lngLat.lat]);
      return;
    }
    if (this.touch) {
      this.onTap(event, vertex);
      return;
    }
    if (vertex) {
      const same = this.selection?.kind === 'vertex' && sameVertex(this.selection.vertex, vertex);
      this.select(same ? null : { kind: 'vertex', vertex });
      return;
    }
    if (this.pointAt(event.point)) {
      this.select(this.selection?.kind === 'point' ? null : { kind: 'point' });
      return;
    }
    if (this.onGround(event.point, event.lngLat)) this.clickEmpty([event.lngLat.lng, event.lngLat.lat]);
  };

  private tilted() {
    return this.map.getPitch() > 0;
  }

  // false for a point of the screen in the sky of a tilted view: the position the map gives for it is not seen there
  private onGround(point: ScreenPoint, { lng, lat }: { lng: number; lat: number }) {
    if (!this.tilted()) return true;
    const back = this.map.project([lng, lat]);
    return Math.hypot(back.x - point.x, back.y - point.y) <= GROUND_TOLERANCE;
  }

  // the position at the centre of the screen (touch mode): in a tilted view, the one seen there on the terrain
  private screenCenter() {
    if (!this.tilted()) return this.map.getCenter();
    const { clientWidth, clientHeight } = this.map.getContainer();
    return this.map.unproject([clientWidth / 2, clientHeight / 2]);
  }

  private clickEmpty(lngLat: number[]) {
    if (this.placingPoint) {
      this.change(movePoint(this.geometry, lngLat), null);
    } else if ((this.drawing || this.inserting) && this.options.linesEditable) {
      this.addAt(lngLat);
    } else if (this.selection) {
      this.select(null);
    }
  }

  // touch mode: a tap adds a position at the centre, or picks a position to move with the map
  private onTap(event: MapMouseEvent, vertex: VertexRef | null) {
    if (vertex) {
      const same = this.moving && sameVertex(this.moving.vertex, vertex);
      this.stopMoving(true);
      if (!same) this.startMoving(vertex);
      return;
    }
    if (this.moving) {
      this.stopMoving(true);
      return;
    }
    if (this.pointAt(event.point)) {
      this.select(this.selection?.kind === 'point' ? null : { kind: 'point' });
      return;
    }
    const center = this.screenCenter();
    this.clickEmpty([center.lng, center.lat]);
  }

  private startMoving(vertex: VertexRef) {
    const position = this.geometry.lines[vertex.line][vertex.index];
    this.moving = { vertex, screen: this.project([position[0], position[1]]), before: this.snapshot(), moved: false };
    this.selection = { kind: 'vertex', vertex };
    this.render();
    this.emitState();
  }

  private stopMoving(commit: boolean) {
    const moving = this.moving;
    if (!moving) return;
    this.moving = null;
    if (commit && moving.moved) {
      const geometry = this.geometry;
      this.geometry = moving.before.geometry;
      this.change(geometry, this.selection, moving.before);
    } else {
      this.render();
      this.emitState();
    }
    this.applyElevations();
    this.publishLegs();
  }

  private onMove = () => {
    if (this.moving) {
      const lngLat = this.map.unproject([this.moving.screen.x, this.moving.screen.y]);
      // a view tilted further can leave the position over the sky: it stays where it was last on the ground
      if (this.onGround(this.moving.screen, lngLat)) {
        this.geometry = moveVertex(this.geometry, this.moving.vertex, [lngLat.lng, lngLat.lat]);
        this.moving.moved = true;
        this.scheduleRender();
      }
    } else if (this.touch && (this.drawing || this.inserting)) {
      this.scheduleRender();
    }
    if (this.insertMarker) this.placeInsertMarker();
  };

  // the position moved with the map: a step of the history once the map stops
  private onMoveEnd = () => {
    // the dots in view of a long track
    if (this.verticesView) this.scheduleRender();
    // what is under a still mouse changed with the view
    this.locate();
    this.pointerChanged();
    const moving = this.moving;
    if (!moving?.moved) return;
    const geometry = this.geometry;
    this.geometry = moving.before.geometry;
    this.change(geometry, this.selection, moving.before);
    moving.before = this.snapshot();
    moving.moved = false;
    this.applyElevations();
  };

  private onDoubleClick = (event: MapMouseEvent) => {
    if (this.inactive() || !(this.drawing || this.inserting)) return;
    event.preventDefault();
    // the second click added a position: the double click ends the line there
    this.drawing = false;
    this.inserting = false;
    this.render();
    this.emitState();
  };

  private startDrag(target: VertexRef | 'point', event: MapMouseEvent | MapTouchEvent) {
    event.preventDefault();
    this.drag = { target, before: this.snapshot(), moved: false };
    this.map.dragPan?.disable();
    this.clearHover();
    this.setCursor();
  }

  private dragTo(point: ScreenPoint, lngLat: { lng: number; lat: number }) {
    // dragged into the sky: it stays where it was
    if (!this.onGround(point, lngLat)) return;
    const drag = this.drag!;
    this.geometry =
      drag.target === 'point'
        ? movePoint(this.geometry, [lngLat.lng, lngLat.lat])
        : moveVertex(this.geometry, drag.target, [lngLat.lng, lngLat.lat]);
    drag.moved = true;
    this.scheduleRender();
  }

  // a drag given up (the geometry changed under it): its target may be gone
  private cancelDrag() {
    if (!this.drag) return;
    this.drag = null;
    this.map.dragPan?.enable();
    this.setCursor();
  }

  private endDrag() {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.map.dragPan?.enable();
    this.setCursor();
    if (!drag.moved) {
      // a click: it selects (the click that follows does it)
      this.applyElevations();
      this.publishLegs();
      return;
    }
    // the click that may follow the drag (a short one) does nothing else; MapLibre sends none after a longer one
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 0);
    const geometry = this.geometry;
    this.geometry = drag.before.geometry;
    const selection: Selection = drag.target === 'point' ? { kind: 'point' } : { kind: 'vertex', vertex: drag.target };
    this.change(geometry, selection, drag.before);
    this.applyElevations();
  }

  private onMouseDown = (event: MapMouseEvent) => {
    if (this.inactive() || this.touch || this.freehand || (event.originalEvent as MouseEvent).button !== 0) return;
    const original = event.originalEvent as MouseEvent;
    if (original.shiftKey || original.ctrlKey || original.metaKey) return;
    const vertex = this.vertexAt(event.point);
    if (vertex) {
      this.startDrag(vertex, event);
      return;
    }
    if (this.pointAt(event.point)) {
      this.startDrag('point', event);
      return;
    }
    // the dot between two positions: a new position, dragged
    const hover = this.segmentAt(event.point);
    if (hover && Math.hypot(hover.point.x - event.point.x, hover.point.y - event.point.y) < SEGMENT_TOLERANCE) {
      const lngLat = this.map.unproject([hover.point.x, hover.point.y]);
      // the straight line between two positions of a tilted view can pass over a ridge, in the sky
      if (!this.onGround(hover.point, lngLat)) return;
      const before = this.snapshot();
      this.geometry = insertVertex(this.geometry, hover.line, hover.index, [lngLat.lng, lngLat.lat]);
      this.startDrag({ line: hover.line, index: hover.index }, event);
      this.drag!.before = before;
      // a step even without a move: the position was added
      this.drag!.moved = true;
      this.scheduleRender();
    }
  };

  private onMouseMove = (event: MapMouseEvent) => {
    if (this.drag) {
      this.dragTo(event.point, event.lngLat);
      return;
    }
    if (this.destroyed || this.touch) return;
    if (this.rectangle) {
      // only for the hint: the mouse is in the map
      if (!this.pointed) {
        this.pointed = { on: 'map' };
        this.pointerChanged();
      }
      return;
    }
    this.pointer = this.onGround(event.point, event.lngLat) ? event.lngLat : null;
    const original = event.originalEvent as MouseEvent | undefined;
    this.modifier = !!original && (original.shiftKey || original.ctrlKey || original.metaKey);
    this.pointerPoint = event.point;
    this.locate();
    this.pointerChanged();
  };

  // what is under the mouse, again when the geometry or the view changed under it
  private locate() {
    const point = this.pointerPoint;
    if (!point || this.touch) return;
    if (this.freehand) {
      this.hover = null;
      this.pointed = { on: 'map' };
      return;
    }
    const vertex = this.vertexAt(point);
    if (vertex) {
      this.hover = null;
      this.pointed = { on: 'vertex', vertex };
    } else if (this.pointAt(point)) {
      this.hover = null;
      this.pointed = { on: 'point' };
    } else {
      this.hover = this.segmentAt(point);
      this.pointed = { on: this.hover ? 'segment' : 'map' };
    }
  }

  private onMouseOut = () => {
    this.pointer = null;
    this.pointerPoint = null;
    this.hover = null;
    this.pointed = null;
    this.pointerChanged();
  };

  // the cursor, the dot on the line, and the hint when what a click does changed
  private pointerChanged() {
    this.setCursor();
    this.scheduleRender();
    if (this.action() !== this.emittedAction) this.emitState();
  }

  private onKeyUp = (event: KeyboardEvent) => {
    const modifier = event.shiftKey || event.ctrlKey || event.metaKey;
    if (modifier === this.modifier) return;
    this.modifier = modifier;
    this.pointerChanged();
  };

  private onMouseUp = () => this.endDrag();

  // without the touch mode, a finger drags a position as a mouse
  private onTouchStart = (event: MapTouchEvent) => {
    if (this.inactive() || this.touch || this.freehand || event.points.length !== 1) return;
    const vertex = this.vertexAt(event.point, TOUCH_VERTEX_TOLERANCE);
    if (vertex) this.startDrag(vertex, event);
    else if (this.pointAt(event.point, TOUCH_VERTEX_TOLERANCE)) this.startDrag('point', event);
  };

  private onTouchMove = (event: MapTouchEvent) => {
    if (this.drag) this.dragTo(event.point, event.lngLat);
  };

  private onTouchEnd = () => this.endDrag();

  private onContextMenu = (event: Event) => {
    // the right button pans the map, as in eslopemap
    if (this.drawing || this.inserting) event.preventDefault();
  };

  private onDocumentPointerDown = (event: PointerEvent) => {
    this.focused = this.map.getContainer().contains(event.target as Node);
  };

  private onKeyDown = (event: KeyboardEvent) => {
    if (!this.modifier && (event.shiftKey || event.ctrlKey || event.metaKey)) this.onKeyUp(event);
    if (!this.focused || isTyping(event.target)) return;
    const key = event.key.toLowerCase();
    const command = event.ctrlKey || event.metaKey;
    if (command && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undo();
    } else if (command && ((key === 'z' && event.shiftKey) || key === 'y')) {
      event.preventDefault();
      this.redo();
    } else if (key === 'delete' || key === 'backspace') {
      if (!this.selection && !this.drawing) return;
      event.preventDefault();
      this.deleteSelection();
    } else if (key === 'escape') {
      if (this.moving) this.stopMoving(true);
      else if (this.rectangle) this.setRectangleMode(false);
      else if (this.selection || this.inserting) this.select(null);
      else if (this.drawing) this.setDrawing(false);
    }
  };

  // --- rectangle selection ---

  private onRectanglePointerDown = (event: PointerEvent) => {
    // not a button over the map ("Draw here"): its click would be lost
    if (!this.rectangle || event.button !== 0 || (event.target as Element).closest('button')) return;
    this.rectangleStart = { x: event.clientX, y: event.clientY };
    this.drawRectangle(event.clientX, event.clientY);
    this.map.dragPan?.disable();
    event.preventDefault();
    event.stopPropagation();
  };

  private onRectanglePointerMove = (event: PointerEvent) => {
    if (this.rectangleStart) this.drawRectangle(event.clientX, event.clientY);
  };

  private onRectanglePointerCancel = () => this.cancelRectangle();

  private onRectanglePointerUp = (event: PointerEvent) => {
    const start = this.rectangleStart;
    if (!start) return;
    this.rectangleStart = null;
    this.rectangleElement.style.display = 'none';
    this.map.dragPan?.enable();
    const rect = this.map.getContainer().getBoundingClientRect();
    const box: [number, number, number, number] = [
      start.x - rect.left,
      start.y - rect.top,
      event.clientX - rect.left,
      event.clientY - rect.top,
    ];
    const span =
      Math.abs(box[2] - box[0]) < 6 || Math.abs(box[3] - box[1]) < 6
        ? null
        : spanInRectangle(this.geometry, box, this.project);
    // the click that ends the rectangle does nothing else
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 0);
    this.select(span ? { kind: 'span', span } : null);
  };

  private drawRectangle(x: number, y: number) {
    const start = this.rectangleStart!;
    const rect = this.map.getContainer().getBoundingClientRect();
    Object.assign(this.rectangleElement.style, {
      display: 'block',
      left: `${Math.min(start.x, x) - rect.left}px`,
      top: `${Math.min(start.y, y) - rect.top}px`,
      width: `${Math.abs(x - start.x)}px`,
      height: `${Math.abs(y - start.y)}px`,
    });
  }

  // --- drawing ---

  private setCursor(cursor?: string) {
    const canvas = this.map.getCanvas() as HTMLCanvasElement | { style?: CSSStyleDeclaration };
    if (!canvas.style) return;
    if (cursor !== undefined) {
      canvas.style.cursor = cursor;
      return;
    }
    const on = this.pointed?.on;
    canvas.style.cursor = this.destroyed
      ? ''
      : this.drag
        ? 'grabbing'
        : on === 'vertex' || on === 'point'
          ? 'pointer'
          : on === 'segment' && this.hover
            ? 'copy'
            : this.rectangle || this.drawing || this.inserting || this.placingPoint
              ? 'crosshair'
              : '';
  }

  private clearHover() {
    if (!this.hover) return;
    this.hover = null;
    if (this.pointed?.on === 'segment') this.pointed = { on: 'map' };
    this.setCursor();
    this.scheduleRender();
  }

  private scheduleRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  private addLayers() {
    const map = this.map;
    const color = this.options.color ?? '#ffff00';
    SOURCES.forEach((id) => map.getSource(id) || map.addSource(id, { type: 'geojson', data: EMPTY }));
    const layers = [
      { id: 'edit-areas', type: 'fill', source: 'edit-areas', paint: { 'fill-color': color, 'fill-opacity': 0.2 } },
      {
        id: 'edit-casing',
        type: 'line',
        source: 'edit-lines',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': CASING_COLOR, 'line-width': 6 },
      },
      {
        id: 'edit-lines',
        type: 'line',
        source: 'edit-lines',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': color, 'line-width': 3 },
      },
      {
        id: 'edit-preview',
        type: 'line',
        source: 'edit-preview',
        paint: { 'line-color': CASING_COLOR, 'line-width': 2, 'line-dasharray': [2, 2] },
      },
      {
        id: 'edit-selection',
        type: 'line',
        source: 'edit-selection',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': SELECTION_COLOR, 'line-width': 6, 'line-opacity': 0.8 },
      },
      {
        id: 'edit-vertices',
        type: 'circle',
        source: 'edit-vertices',
        paint: {
          // by the zoom (a "zoom" expression has to be the top one): the ends and the selection bigger
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10,
            ['case', ['get', 'selected'], 7, ['!=', ['get', 'role'], 'middle'], 6, 3.5],
            14,
            ['case', ['get', 'selected'], 7, ['!=', ['get', 'role'], 'middle'], 6, 4.5],
            17,
            ['case', ['get', 'selected'], 7, ['!=', ['get', 'role'], 'middle'], 6, 5.5],
          ],
          'circle-color': [
            'case',
            ['get', 'selected'],
            SELECTION_COLOR,
            ['==', ['get', 'role'], 'start'],
            '#2ca02c',
            ['==', ['get', 'role'], 'end'],
            '#d62728',
            'white',
          ],
          'circle-stroke-color': CASING_COLOR,
          'circle-stroke-width': 1.5,
        },
      },
      {
        id: 'edit-point',
        type: 'circle',
        source: 'edit-point',
        paint: {
          'circle-radius': ['case', ['get', 'selected'], 9, 8],
          'circle-color': ['case', ['get', 'selected'], SELECTION_COLOR, '#ff7f0e'],
          'circle-stroke-color': 'white',
          'circle-stroke-width': 2.5,
        },
      },
      {
        id: 'edit-hover',
        type: 'circle',
        source: 'edit-hover',
        paint: {
          'circle-radius': 5,
          'circle-color': '#999',
          'circle-stroke-color': 'white',
          'circle-stroke-width': 1.5,
        },
      },
    ] as const;
    layers.forEach(
      (layer) =>
        map.getLayer(layer.id) ||
        map.addLayer(layer as never, layer.type === 'circle' ? undefined : this.options.linesBefore)
    );
  }

  // the source set again when what it shows changed
  private setDataWhen(id: string, deps: unknown[], build: () => GeoJSON.Feature[]) {
    const previous = this.rendered.get(id);
    if (previous && previous.every((dep, i) => dep === deps[i])) return;
    this.rendered.set(id, deps);
    this.setData(id, build());
  }

  /**
   * The positions drawn as dots: all of them, unless there are many (a long GPS track), then those in view when they
   * are few enough, else the ends of the lines only. Kept until the view leaves the area taken, or the zoom changes.
   */
  private verticesArea(): VerticesArea {
    const total = this.geometry.lines.reduce((sum, line) => sum + line.length, 0);
    if (total <= VERTEX_BUDGET) {
      this.verticesView = null;
      return { key: 0, mode: 'all' };
    }
    const view = this.viewBox();
    const zoom = Math.round(this.map.getZoom() * 2);
    const known = this.verticesView;
    if (known && known.geometry === this.geometry && known.zoom === zoom && boxContains(known.area.box!, view)) {
      return known.area;
    }
    // the view and as much around it: a small move does not ask again
    const [dx, dy] = [view[2] - view[0], view[3] - view[1]];
    const box: Box = [view[0] - dx, view[1] - dy, view[2] + dx, view[3] + dy];
    let inside = 0;
    for (const line of this.geometry.lines) {
      for (const position of line) if (inBox(position, box)) inside++;
    }
    const area: VerticesArea = { key: ++this.verticesViews, mode: inside <= VERTEX_BUDGET ? 'box' : 'ends', box };
    this.verticesView = { geometry: this.geometry, zoom, area };
    return area;
  }

  private setData(id: string, features: GeoJSON.Feature[]) {
    (this.map.getSource(id) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  }

  private render() {
    if (this.destroyed) return;
    const { lines, polygons, point } = this.geometry;
    const closed = !!polygons;
    const lngLat = ([lon, lat]: number[]) => [lon, lat];
    const feature = (geometry: GeoJSON.Geometry, properties: Record<string, unknown> = {}): GeoJSON.Feature => ({
      type: 'Feature',
      geometry,
      properties,
    });
    const editable = !!this.options.linesEditable;

    // the sources of the geometry are set again when it, or what they show of it, changed: not on each move of the
    // pointer (a track of 50 000 positions takes a second to set)
    const geometry = this.geometry;
    // the lines, the rings closed, and the areas filled
    this.setDataWhen('edit-lines', [geometry], () =>
      lines
        .filter((line) => line.length > 1)
        .map((line) => feature({ type: 'LineString', coordinates: (closed ? [...line, line[0]] : line).map(lngLat) }))
    );
    this.setDataWhen('edit-areas', [geometry], () => (closed ? this.areaFeatures(feature, lngLat) : []));

    // the positions, the ends of the lines in their colours
    const selected = this.selectedSpan();
    const selectedVertex = this.selection?.kind === 'vertex' ? this.selection.vertex : null;
    const area = editable ? this.verticesArea() : null;
    this.setDataWhen(
      'edit-vertices',
      [geometry, selectedVertex?.line, selectedVertex?.index, editable, area?.key],
      () =>
        editable
          ? lines.flatMap((line, l) =>
              line.flatMap((position, index) => {
                const end = !closed && (index === 0 || index === line.length - 1);
                const isSelected = !!selectedVertex && selectedVertex.line === l && selectedVertex.index === index;
                // a long track: only those in view, or only the ends and the one selected when still too many
                if (!end && !isSelected && area!.mode !== 'all') {
                  if (area!.mode === 'ends' || !inBox(position, area!.box!)) return [];
                }
                return [
                  feature(
                    { type: 'Point', coordinates: lngLat(position) },
                    {
                      line: l,
                      index,
                      role: closed ? 'middle' : index === 0 ? 'start' : index === line.length - 1 ? 'end' : 'middle',
                      selected: isSelected,
                    }
                  ),
                ];
              })
            )
          : []
    );
    this.setDataWhen('edit-selection', [geometry, this.selection], () =>
      selected && selected.end > selected.start
        ? [
            feature({
              type: 'LineString',
              coordinates: lines[selected.line].slice(selected.start, selected.end + 1).map(lngLat),
            }),
          ]
        : []
    );
    this.setDataWhen('edit-point', [point, this.selection?.kind === 'point'], () =>
      point
        ? [feature({ type: 'Point', coordinates: lngLat(point) }, { selected: this.selection?.kind === 'point' })]
        : []
    );
    this.setData(
      'edit-hover',
      this.hover ? [feature({ type: 'Point', coordinates: lngLat(this.unprojected(this.hover.point)) })] : []
    );
    const preview = this.previewLines();
    this.setData(
      'edit-preview',
      preview.map((coordinates) => feature({ type: 'LineString', coordinates }))
    );
    this.updateLabel(preview[0]);

    this.crosshairElement.classList.toggle(
      'is-visible',
      this.touch && !this.freehand && (this.drawing || this.inserting || !!this.moving || this.placingPoint)
    );
    this.updateInsertMarker();
    this.setCursor();
  }

  // a polygon of each area, its first ring the exterior one and the others holes (not filled)
  private areaFeatures(
    feature: (geometry: GeoJSON.Geometry) => GeoJSON.Feature,
    lngLat: (position: number[]) => number[]
  ): GeoJSON.Feature[] {
    const rings = new Map<number, number[][][]>();
    this.geometry.lines.forEach((line, i) => {
      if (line.length < minPositions(this.geometry)) return;
      const polygon = this.geometry.polygons![i] ?? 0;
      rings.set(polygon, [...(rings.get(polygon) ?? []), [...line, line[0]].map(lngLat)]);
    });
    return [...rings.values()].map((coordinates) => feature({ type: 'Polygon', coordinates }));
  }

  private unprojected(point: ScreenPoint) {
    const { lng, lat } = this.map.unproject([point.x, point.y]);
    return [lng, lat];
  }

  // where the next position would go: from the end of the line drawn, or between the selected one and the next
  private previewLines(): number[][][] {
    if (!(this.drawing || this.inserting) || this.moving || this.drag || this.freehand) return [];
    let target: number[] | null = null;
    if (this.touch) {
      const center = this.screenCenter();
      target = [center.lng, center.lat];
    } else if (this.pointer && !this.hover) {
      target = [this.pointer.lng, this.pointer.lat];
    }
    if (!target) return [];
    const at = ([lon, lat]: number[]) => [lon, lat];
    if (this.inserting && this.selection?.kind === 'vertex') {
      const { line, index } = this.selection.vertex;
      const positions = this.geometry.lines[line];
      const next = positions[index + 1] ?? (this.geometry.polygons ? positions[0] : undefined);
      return [[at(positions[index]), target], ...(next ? [[target, at(next)]] : [])];
    }
    const last: Line | undefined = this.geometry.lines[this.geometry.lines.length - 1];
    if (!last?.length) return [];
    return [
      [at(last[last.length - 1]), target],
      ...(this.geometry.polygons && last.length > 1 ? [[target, at(last[0])]] : []),
    ];
  }

  // the label at the end of the preview: its distance from the last position and its bearing at once, the elevation
  // when the terrain model answers (not at all offline). Rendering is once per frame, and an answer for a place the
  // pointer left is dropped
  private updateLabel(segment: number[][] | undefined) {
    if (!segment) {
      this.labelRequest++;
      this.labelAt = '';
      this.labelSegment = null;
      this.labelMarker?.remove();
      this.labelMarker = null;
      return;
    }
    const [from, to] = segment;
    this.labelSegment = segment;
    const key = `${to[0]},${to[1]}`;
    if (key !== this.labelAt) {
      this.labelAt = key;
      this.labelElevation = null;
      const request = ++this.labelRequest;
      this.options.elevations?.([[to[0], to[1]]]).then(
        (values) => {
          if (this.destroyed || request !== this.labelRequest || !Number.isFinite(values[0])) return;
          this.labelElevation = values[0];
          if (this.labelSegment) this.showLabel(this.labelSegment[0], this.labelSegment[1]);
        },
        () => undefined
      );
    }
    this.showLabel(from, to);
  }

  private showLabel(from: number[], to: number[]) {
    if (!this.labelMarker) {
      const element = document.createElement('div');
      element.className = 'track-editor-label';
      this.labelMarker = new Marker({ element, anchor: 'top-left', offset: [14, 14] }).setLngLat([to[0], to[1]]);
      this.labelMarker.addTo(this.map);
    }
    const language = this.options.language;
    const parts = [
      formatDistance(distance(from, to), language),
      `${Math.round(bearing(from, to)) % 360}°`,
      ...(this.labelElevation === null ? [] : [`${formatNumber(this.labelElevation, language)} m`]),
    ];
    this.labelMarker.setLngLat([to[0], to[1]]);
    this.labelMarker.getElement().textContent = parts.join(' · ');
  }

  // the "+" button next to the position selected: insert after it
  private updateInsertMarker() {
    const vertex = this.selection?.kind === 'vertex' ? this.selection.vertex : null;
    if (!vertex || !this.options.linesEditable) {
      this.insertMarker?.remove();
      this.insertMarker = null;
      return;
    }
    if (!this.insertMarker) {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'track-editor-insert';
      element.textContent = this.options.texts?.drawHere ?? 'Draw here';
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        this.toggleInserting();
      });
      // not a click or a tap on the map under it (MapLibre listens to the container)
      for (const type of ['mousedown', 'touchstart', 'touchend', 'dblclick']) {
        element.addEventListener(type, (event) => event.stopPropagation());
      }
      // placed before it is added: MapLibre places it on the map at once
      const position = this.geometry.lines[vertex.line][vertex.index];
      this.insertMarker = new Marker({ element, anchor: 'left', offset: [10, 0] }).setLngLat([
        position[0],
        position[1],
      ]);
      this.insertMarker.addTo(this.map);
    }
    this.insertMarker.getElement().classList.toggle('is-active', this.inserting);
    this.placeInsertMarker();
  }

  private placeInsertMarker() {
    const vertex = this.selection?.kind === 'vertex' ? this.selection.vertex : null;
    const position = vertex && this.geometry.lines[vertex.line]?.[vertex.index];
    if (position) this.insertMarker?.setLngLat([position[0], position[1]]);
  }

  private emitState() {
    if (this.destroyed) return;
    const state = this.state;
    this.emittedAction = state.action;
    this.options.onState?.(state);
  }
}

const sameVertex = (a: VertexRef, b: VertexRef) => a.line === b.line && a.index === b.index;
