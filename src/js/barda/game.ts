// The Barda game (BardaView.vue): the evening at the hut, packing the bag for tomorrow's climb. Gear falls into the open
// bag (rules.ts), full rows are cinched away by a strap and give metres of ascent; now and then a marmot peeks out of a
// side pocket to nibble at the gear. Drawn on a canvas in low-resolution pixels that CSS scales up; the view owns the
// texts, the screens and the best score, this module only plays
import { ITEMS, MARMOT, PALETTE, type Shape } from './gear';
import {
  boxSize,
  type Board,
  COLS,
  createBag,
  dropped,
  emptyBoard,
  fallInterval,
  fits,
  fullRows,
  isRare,
  itemShape,
  lock,
  marmotTargets,
  METRES_FOR_ROWS,
  moved,
  type Next,
  type Piece,
  pieceCells,
  removeRows,
  ROTATIONS,
  rotated,
  ROWS,
  SHAPE_NAMES,
  spawnPiece,
  type Stage,
  stageOf,
} from './rules';

import { makeSprite, newCanvas, paintRows } from '@/js/pixel-games/sprite';

export type BardaPopup = 'rows' | 'perfect' | 'stage' | 'rare' | 'marmot' | 'shoo' | 'munch';

export interface BardaEvents {
  score(metres: number, stage: Stage): void;
  /**
   * Rows packed (value: metres), a perfect pack, a new stage, a rare item, the marmot coming, shooed (value: metres) or
   * biting; x and y in CSS pixels in the game's element
   */
  popup(kind: BardaPopup, x: number, y: number, value: number): void;
  /** Where the labels of the lid's two windows go (top centre, in CSS pixels), and the size of a canvas pixel */
  layout(next: { x: number; y: number }, pocket: { x: number; y: number }, scale: number): void;
  /** The bag does not close */
  gameOver(metres: number, stage: Stage): void;
}

const C = 8; // a cell, in canvas pixels
// the bag and its lid in a frame of 96 x 212 canvas pixels, standing on the table at the bottom of the screen
const FRAME_WIDTH = 96;
const FRAME_HEIGHT = 212;
const BOARD_X = 8;
const BOARD_Y = 60;
const NEXT_BOX = [10, 32, 36, 20] as const;
const POCKET_BOX = [50, 32, 36, 20] as const;

const CLEAR_SECONDS = 0.42; // a flash, then the strap slides across and buckles
const SHOO_METRES = 25;
const MARMOT_FROM_METRES = 200;
const MARMOT_MEAN_SECONDS = 30;
const MARMOT_PEEK_SECONDS = 1.8; // time to shoo it
const MARMOT_CHEW_SECONDS = 0.6;

// input, in canvas pixels and milliseconds
const DRAG_COLUMN = 6; // the thumb moves this much: one column
const DRAG_ROW = 7; // down this much: one row
const TAP_MS = 250;
const TAP_MOVE = 2;
const SWIPE_DOWN = 12;

const DEMO: [Shape, number, number, number][] = [
  ['L', 0, 0, 0],
  ['O', 0, 3, 0],
  ['I', 0, 5, 0],
  ['J', 0, 4, 2],
  ['Z', 0, 0, 1],
  ['T', 0, 6, 0],
  ['S', 0, 2, 0],
];

interface Marmot {
  side: 'left' | 'right';
  x: number;
  y: number;
  phase: 'peek' | 'chew' | 'leave';
  timer: number;
}

/** Per shape and item, the 4 orientations of its picture in its box: quarter turns are pixel exact */
function makePictures() {
  return Object.fromEntries(
    SHAPE_NAMES.map((shape) => {
      const size = boxSize(shape) * C;
      return [
        shape,
        ITEMS[itemShape(shape)].map((item) => {
          const base = newCanvas(size, size);
          paintRows(base.context, item.px, PALETTE, 0, shape === 'I' ? C : 0, shape === 'L');
          return [0, 1, 2, 3].map((rotation) => {
            const turned = newCanvas(size, size);
            turned.context.translate(size / 2, size / 2);
            turned.context.rotate((rotation * Math.PI) / 2);
            turned.context.drawImage(base.canvas, -size / 2, -size / 2);
            return turned.canvas;
          });
        }),
      ];
    })
  ) as Record<Shape, HTMLCanvasElement[][]>;
}

/** The bounds of a piece's cells in its box, in canvas pixels */
function pieceBounds(shape: Shape, rotation: number) {
  const xs = ROTATIONS[shape][rotation].map(([x]) => x);
  const ys = ROTATIONS[shape][rotation].map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x: x * C, y: y * C, width: (Math.max(...xs) - x + 1) * C, height: (Math.max(...ys) - y + 1) * C };
}

export function createBarda(canvas: HTMLCanvasElement, events: BardaEvents, random: () => number = Math.random) {
  const ctx = canvas.getContext('2d')!;
  const pictures = makePictures();
  // facing the bag from its left side, mirrored on its right side; a light outline sets it off the wood and the bag
  const MARMOT_OUTLINE = '#f3f7fb';
  const marmotSprites = MARMOT.map((rows) => makeSprite(rows, PALETTE, MARMOT_OUTLINE));
  const marmotSpritesMirrored = MARMOT.map((rows) =>
    makeSprite(
      rows.map((row) => [...row].reverse().join('')),
      PALETTE,
      MARMOT_OUTLINE
    )
  );

  let viewWidth = FRAME_WIDTH;
  let viewHeight = FRAME_HEIGHT;
  let scale = 4;
  let ox = 0; // the frame's top left corner, in canvas pixels
  let oy = 0;

  let state: 'ready' | 'playing' | 'paused' | 'over' = 'ready';
  let board: Board = emptyBoard();
  let bag = createBag(random);
  let current: Piece | null = null;
  let held: Next | null = null;
  let canHold = true;
  let fallTimer = 0;
  let metres = 0;
  let clearing: { rows: number[]; timer: number } | null = null;
  let marmot: Marmot | null = null;
  let pocketFlash = 0;
  let drag: {
    id: number;
    x0: number;
    y0: number;
    at: number;
    column: number;
    rows: number;
    moved: boolean;
    x: number;
    y: number;
  } | null = null;

  // --- layout ---

  function fit() {
    const { clientWidth, clientHeight } = canvas.parentElement!;
    // as big as it fits, in whole screen pixels: a canvas pixel can be 2.67 CSS pixels, 8 pixels of a phone's screen
    const ratio = devicePixelRatio || 1;
    scale = Math.max(2, Math.floor(Math.min(clientWidth / FRAME_WIDTH, clientHeight / FRAME_HEIGHT) * ratio) / ratio);
    viewWidth = Math.ceil(clientWidth / scale);
    viewHeight = Math.ceil(clientHeight / scale);
    canvas.width = viewWidth;
    canvas.height = viewHeight;
    canvas.style.width = `${viewWidth * scale}px`;
    canvas.style.height = `${viewHeight * scale}px`;
    ctx.imageSmoothingEnabled = false;
    ox = Math.floor((viewWidth - FRAME_WIDTH) / 2);
    oy = Math.max(0, viewHeight - FRAME_HEIGHT);
    // the labels above the windows, centred on them
    const label = ([x, y, width]: readonly number[]) => ({ x: (ox + x + width / 2) * scale, y: (oy + y - 7) * scale });
    events.layout(label(NEXT_BOX), label(POCKET_BOX), scale);
  }

  const toScreen = (x: number, y: number) => [(ox + x) * scale, (oy + y) * scale] as const;
  const popup = (kind: BardaPopup, x: number, y: number, value = 0) => events.popup(kind, ...toScreen(x, y), value);

  // --- play ---

  function demo() {
    board = emptyBoard();
    for (const [shape, rotation, x, item] of DEMO) {
      const piece = { shape, item, rotation, x, y: -2 };
      if (fits(board, piece)) {
        lock(board, dropped(board, piece));
      }
    }
    bag = createBag(random);
    held = null;
    current = null;
  }

  function spawn(next?: Next) {
    const fromBag = !next;
    const { shape, item } = next ?? bag.next();
    const piece = spawnPiece(shape, item);
    drag = null;
    if (!fits(board, piece)) {
      current = null;
      gameOver();
      return;
    }
    current = piece;
    fallTimer = 0;
    if (fromBag && isRare({ shape, item })) {
      popup('rare', FRAME_WIDTH / 2, BOARD_Y + 6 * C);
    }
  }

  function gameOver() {
    state = 'over';
    marmot = null;
    events.gameOver(metres, stageOf(metres));
  }

  function setMetres(value: number) {
    const before = stageOf(metres);
    metres = value;
    const stage = stageOf(metres);
    events.score(metres, stage);
    if (stage !== before) {
      popup('stage', FRAME_WIDTH / 2, BOARD_Y + 3 * C);
    }
  }

  function move(dx: number, dy: number) {
    const next = current && moved(board, current, dx, dy);
    if (next) {
      current = next;
    }
    return !!next;
  }

  function turn(dir: 1 | -1) {
    const next = current && rotated(board, current, dir);
    if (next) {
      current = next;
    }
  }

  function lockCurrent() {
    const piece = current!;
    current = null;
    if (!lock(board, piece)) {
      gameOver();
      return;
    }
    canHold = true;
    const rows = fullRows(board);
    if (rows.length) {
      clearing = { rows, timer: 0 };
      marmot = null; // the strap scares it away
    } else {
      spawn();
    }
  }

  function drop() {
    if (current) {
      current = dropped(board, current);
      lockCurrent();
    }
  }

  /** Into the lid's pocket, or out of it in exchange; once per piece */
  function keep() {
    if (!current || !canHold) {
      return;
    }
    const kept = held;
    held = { shape: current.shape, item: current.item };
    spawn(kept ?? undefined);
    canHold = false;
    pocketFlash = 0.25;
  }

  function finishClearing() {
    const rows = clearing!.rows;
    clearing = null;
    board = removeRows(board, rows);
    const gained = METRES_FOR_ROWS[Math.min(4, rows.length)];
    popup('rows', FRAME_WIDTH / 2, BOARD_Y + rows[0] * C, gained);
    if (rows.length === 4) {
      popup('perfect', FRAME_WIDTH / 2, BOARD_Y + rows[0] * C - 9);
    }
    setMetres(metres + gained);
    spawn();
  }

  // --- the marmot ---

  const marmotBox = (m: Marmot) => {
    const { width, height } = marmotSprites[0];
    const out = m.phase === 'leave' ? Math.max(0, 1 - m.timer / 0.3) : Math.min(1, m.timer / 0.2);
    // leaning out of the pocket on the side of the bag, up and over it: its body on the strap and the wall, its nose
    // over the cell it wants
    const lean = Math.round(out * 7);
    const x = m.side === 'left' ? BOARD_X - width - 2 + lean : BOARD_X + COLS * C + 2 - lean;
    return { x, y: BOARD_Y + m.y * C - 3 - Math.round(out * 3), width, height };
  };

  function maybeMarmot(dt: number) {
    if (marmot || metres < MARMOT_FROM_METRES || random() >= dt / MARMOT_MEAN_SECONDS) {
      return;
    }
    const side = random() < 0.5 ? 'left' : 'right';
    const targets = marmotTargets(board, side);
    if (!targets.length) {
      return; // nothing within reach
    }
    const target = targets[Math.floor(random() * targets.length)];
    marmot = { side, ...target, phase: 'peek', timer: 0 };
    const box = marmotBox(marmot);
    popup('marmot', box.x + box.width / 2, box.y - 4);
  }

  function moveMarmot(dt: number) {
    if (!marmot) {
      return;
    }
    marmot.timer += dt;
    if (marmot.phase === 'peek' && marmot.timer > MARMOT_PEEK_SECONDS) {
      marmot.phase = 'chew';
      marmot.timer = 0;
    } else if (marmot.phase === 'chew' && marmot.timer > MARMOT_CHEW_SECONDS) {
      if (board[marmot.y][marmot.x]) {
        board[marmot.y][marmot.x] = null;
        popup('munch', BOARD_X + marmot.x * C + C / 2, BOARD_Y + marmot.y * C);
      }
      marmot.phase = 'leave';
      marmot.timer = 0;
    } else if (marmot.phase === 'leave' && marmot.timer > 0.3) {
      marmot = null;
    }
  }

  function shoo() {
    if (marmot && marmot.phase !== 'leave') {
      const box = marmotBox(marmot);
      popup('shoo', box.x + box.width / 2, box.y - 4, SHOO_METRES);
      marmot.phase = 'leave';
      marmot.timer = 0;
      setMetres(metres + SHOO_METRES);
    }
  }

  // --- update ---

  function update(dt: number) {
    pocketFlash = Math.max(0, pocketFlash - dt);
    if (clearing) {
      clearing.timer += dt;
      if (clearing.timer > CLEAR_SECONDS) {
        finishClearing();
      }
      return;
    }
    maybeMarmot(dt);
    moveMarmot(dt);
    if (!current) {
      return;
    }
    fallTimer += dt;
    if (fallTimer >= fallInterval(metres)) {
      fallTimer = 0;
      if (!move(0, 1)) {
        lockCurrent();
      }
    }
  }

  // --- drawing ---

  function rect(x: number, y: number, width: number, height: number, colour: string) {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, width, height);
  }

  function drawRoom() {
    // the hut's plank wall and the table the bag stands on
    const tableY = oy + FRAME_HEIGHT - 18;
    for (let x = (ox % 12) - 12; x < viewWidth; x += 12) {
      rect(x, 0, 12, tableY, Math.floor((x - ox) / 12) % 2 ? '#6b4423' : '#74492a');
      rect(x, 0, 1, tableY, '#4a2e18');
      rect(x + 6, Math.max(14, oy + 14), 1, 1, '#4a2e18');
    }
    rect(0, tableY, viewWidth, 2, '#c08a52');
    rect(0, tableY + 2, viewWidth, 6, '#a0703f');
    rect(0, tableY + 8, viewWidth, 1, '#4a2e18');
    rect(0, tableY + 9, viewWidth, viewHeight - tableY - 9, '#7a4e2a');
  }

  function drawBag() {
    rect(8, 194, 84, 3, 'rgb(0 0 0 / 30%)');
    // the body, its seams and side straps
    rect(4, 57, 88, 137, '#1a1a22');
    rect(5, 58, 86, 135, '#d8312a');
    rect(5, 189, 86, 4, '#a3221d');
    rect(5, 58, 86, 1, '#e8574f');
    for (const x of [2, 91]) {
      rect(x, 72, 3, 112, '#22345f');
      for (const y of [104, 150]) {
        rect(x - 1, y, 5, 5, '#ffcc2f');
        rect(x, y + 1, 3, 3, '#22345f');
      }
    }
    // the inside, with a dot at each cell
    rect(BOARD_X - 1, BOARD_Y - 1, COLS * C + 2, ROWS * C + 2, '#0b1830');
    rect(BOARD_X, BOARD_Y, COLS * C, ROWS * C, '#132544');
    ctx.fillStyle = '#1f3560';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        ctx.fillRect(BOARD_X + x * C, BOARD_Y + y * C, 1, 1);
      }
    }
    // the lid, its buckle and its two windows: next, and the pocket
    rect(6, 22, 84, 35, '#1a1a22');
    rect(7, 23, 82, 33, '#e0463e');
    rect(7, 23, 82, 1, '#f07a6f');
    rect(7, 53, 82, 3, '#a3221d');
    rect(45, 18, 6, 6, '#1a1a22');
    rect(46, 19, 4, 4, '#ffcc2f');
    for (const [x, y, width, height] of [NEXT_BOX, POCKET_BOX]) {
      rect(x - 1, y - 1, width + 2, height + 2, '#1a1a22');
      rect(x, y, width, height, '#132544');
    }
    if (pocketFlash > 0) {
      rect(POCKET_BOX[0], POCKET_BOX[1], POCKET_BOX[2], POCKET_BOX[3], '#2a4a7a');
    }
  }

  function drawCell(shape: Shape, item: number, rotation: number, sx: number, sy: number, x: number, y: number) {
    ctx.drawImage(pictures[shape][item][rotation], sx * C, sy * C, C, C, BOARD_X + x * C, BOARD_Y + y * C, C, C);
  }

  function drawPreview(next: Next | null, [x, y, width, height]: readonly number[]) {
    if (next) {
      const bounds = pieceBounds(next.shape, 0);
      ctx.drawImage(
        pictures[next.shape][next.item][0],
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        x + Math.floor((width - bounds.width) / 2),
        y + Math.floor((height - bounds.height) / 2),
        bounds.width,
        bounds.height
      );
    }
  }

  function drawClearing() {
    const { rows, timer } = clearing!;
    for (const row of rows) {
      const y = BOARD_Y + row * C;
      if (timer < 0.14) {
        rect(BOARD_X, y, COLS * C, C, Math.floor(timer * 30) % 2 ? '#ffffff' : '#ffcc2f');
        continue;
      }
      const done = Math.min(1, (timer - 0.14) / 0.18);
      const width = Math.round(COLS * C * done);
      rect(BOARD_X, y + 2, width, 4, '#10223d');
      rect(BOARD_X, y + 2, width, 1, '#3d5a80');
      if (done >= 1) {
        rect(BOARD_X + 36, y + 1, 8, 6, '#ffcc2f');
        rect(BOARD_X + 38, y + 3, 4, 2, '#10223d');
      }
    }
  }

  function drawMarmot() {
    const m = marmot!;
    const box = marmotBox(m);
    const chewing = m.phase === 'chew' && Math.floor(m.timer * 8) % 2 === 1;
    const sprites = m.side === 'left' ? marmotSprites : marmotSpritesMirrored;
    ctx.drawImage(sprites[chewing ? 1 : 0], box.x, box.y);
  }

  function draw() {
    drawRoom();
    ctx.save();
    ctx.translate(ox, oy);
    drawBag();
    board.forEach((row, y) =>
      row.forEach((cell, x) => cell && drawCell(cell.shape, cell.item, cell.rotation, cell.sx, cell.sy, x, y))
    );
    if (current) {
      // where it lands
      ctx.fillStyle = 'rgb(255 255 255 / 14%)';
      for (const [x, y] of pieceCells(dropped(board, current))) {
        if (y >= 0) {
          ctx.fillRect(BOARD_X + x * C, BOARD_Y + y * C, C, C);
        }
      }
      for (const [x, y, sx, sy] of pieceCells(current)) {
        if (y >= 0) {
          drawCell(current.shape, current.item, current.rotation, sx, sy, x, y);
        }
      }
    }
    if (clearing) {
      drawClearing();
    }
    if (marmot) {
      drawMarmot();
    }
    drawPreview(state === 'ready' ? null : bag.peek(), NEXT_BOX);
    drawPreview(held, POCKET_BOX);
    ctx.restore();
  }

  // --- loop and input ---

  let lastFrameTime = performance.now();
  let frameRequest = 0;

  function frame(now: number) {
    // clamped: a slow frame or a tab switch never drops a piece at once
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    if (state === 'playing') {
      update(dt);
    }
    draw();
    frameRequest = requestAnimationFrame(frame);
  }

  /** Canvas pixels in the frame, from a pointer event */
  const framePoint = (event: PointerEvent) => [event.offsetX / scale - ox, event.offsetY / scale - oy] as const;
  const inBox = (x: number, y: number, box: { x: number; y: number; width: number; height: number }, margin = 0) =>
    x >= box.x - margin && x <= box.x + box.width + margin && y >= box.y - margin && y <= box.y + box.height + margin;

  const onPointerDown = (event: PointerEvent) => {
    if (state !== 'playing') {
      return;
    }
    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
    const [x, y] = framePoint(event);
    drag = {
      id: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      at: performance.now(),
      column: current?.x ?? 0,
      rows: 0,
      moved: false,
      x,
      y,
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id || !current || clearing) {
      return;
    }
    const dx = (event.clientX - drag.x0) / scale;
    const dy = (event.clientY - drag.y0) / scale;
    if (Math.abs(dx) > TAP_MOVE || Math.abs(dy) > TAP_MOVE) {
      drag.moved = true;
    }
    const column = drag.column + Math.round(dx / DRAG_COLUMN);
    while (current && current.x < column && move(1, 0));
    while (current && current.x > column && move(-1, 0));
    while (current && drag && drag.rows < Math.floor(dy / DRAG_ROW) && move(0, 1)) {
      drag.rows++;
      fallTimer = 0;
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    const ended = drag;
    drag = null;
    if (!ended || event.pointerId !== ended.id || state !== 'playing' || clearing) {
      return;
    }
    const time = performance.now() - ended.at;
    const dx = (event.clientX - ended.x0) / scale;
    const dy = (event.clientY - ended.y0) / scale;
    if (!ended.moved && time < TAP_MS) {
      const [px, py, width, height] = POCKET_BOX;
      if (marmot && inBox(ended.x, ended.y, marmotBox(marmot), 4)) {
        shoo();
      } else if (inBox(ended.x, ended.y, { x: px, y: py - 8, width, height: height + 8 })) {
        keep();
      } else {
        turn(1);
      }
    } else if (dy > SWIPE_DOWN && time < TAP_MS && dy > Math.abs(dx) * 1.5) {
      drop();
    }
  };

  const onPointerCancel = () => (drag = null);

  const onKey = (event: KeyboardEvent) => {
    if (state !== 'playing' || clearing) {
      return;
    }
    const actions: Record<string, () => void> = {
      ArrowLeft: () => move(-1, 0),
      ArrowRight: () => move(1, 0),
      ArrowDown: () => move(0, 1) && (fallTimer = 0),
      ArrowUp: () => turn(1),
      x: () => turn(1),
      z: () => turn(-1),
      ' ': drop,
      c: keep,
      m: shoo,
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  const resizeObserver = new ResizeObserver(fit);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  addEventListener('keydown', onKey);
  resizeObserver.observe(canvas.parentElement!);
  fit();
  demo();
  frameRequest = requestAnimationFrame(frame);

  return {
    start() {
      board = emptyBoard();
      bag = createBag(random);
      held = null;
      canHold = true;
      clearing = null;
      marmot = null;
      metres = 0;
      state = 'playing';
      events.score(0, stageOf(0));
      spawn();
    },
    pause() {
      if (state === 'playing') {
        state = 'paused';
        drag = null;
      }
    },
    resume() {
      if (state === 'paused') {
        state = 'playing';
        lastFrameTime = performance.now();
      }
    },
    get state() {
      return state;
    },
    destroy() {
      cancelAnimationFrame(frameRequest);
      resizeObserver.disconnect();
      removeEventListener('keydown', onKey);
    },
  };
}

export type Barda = ReturnType<typeof createBarda>;
