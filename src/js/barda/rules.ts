// The rules of the Barda game (game.ts), without any drawing: a bag of 10 columns and 16 rows where pieces fall, turn
// and pack; full rows are cinched away and give metres of ascent. Each cell keeps which part of which picture it shows
import { ITEMS, type ItemShape, type Shape } from './gear';

export const COLS = 10;
export const ROWS = 16;

/** The cells of each shape in its spawn orientation, in a square box; I sits on the second row of its box */
const SPAWN_CELLS: Record<Shape, string[]> = {
  I: ['....', 'XXXX', '....', '....'],
  O: ['XX', 'XX'],
  T: ['XXX', '.X.', '...'],
  S: ['.XX', 'XX.', '...'],
  Z: ['XX.', '.XX', '...'],
  J: ['X..', 'XXX', '...'],
  L: ['..X', 'XXX', '...'],
};

export const SHAPE_NAMES = Object.keys(SPAWN_CELLS) as Shape[];

/** The box size of a shape, in cells */
export const boxSize = (shape: Shape) => SPAWN_CELLS[shape].length;

/** The shape whose pictures a shape uses: L draws J's in a mirror */
export const itemShape = (shape: Shape): ItemShape => (shape === 'L' ? 'J' : shape);

/** Per shape, its 4 orientations (quarter turns clockwise) as [x, y] cells in its box */
export const ROTATIONS = Object.fromEntries(
  SHAPE_NAMES.map((shape) => {
    const n = boxSize(shape);
    let cells: [number, number][] = [];
    SPAWN_CELLS[shape].forEach((row, y) => [...row].forEach((char, x) => char === 'X' && cells.push([x, y])));
    const rotations: [number, number][][] = [];
    for (let rotation = 0; rotation < 4; rotation++) {
      rotations.push(cells);
      cells = cells.map(([x, y]) => [n - 1 - y, x]);
    }
    return [shape, rotations];
  })
) as Record<Shape, [number, number][][]>;

export interface Piece {
  shape: Shape;
  /** Which item of its shape it shows (gear.ts) */
  item: number;
  rotation: number;
  /** The top left corner of its box, in cells; y < 0 is above the bag */
  x: number;
  y: number;
}

/** A packed cell: the part (sx, sy) of the box of the piece it came from */
export interface Cell {
  shape: Shape;
  item: number;
  rotation: number;
  sx: number;
  sy: number;
}

export type Board = (Cell | null)[][];

export const emptyBoard = (): Board => Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));

/** The cells of a piece on the board: x, y, and x, y in its box */
export const pieceCells = (piece: Piece) =>
  ROTATIONS[piece.shape][piece.rotation].map(([sx, sy]) => [piece.x + sx, piece.y + sy, sx, sy] as const);

export const fits = (board: Board, piece: Piece) =>
  pieceCells(piece).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !board[y][x]));

/** At the top, in the middle */
export function spawnPiece(shape: Shape, item: number): Piece {
  return { shape, item, rotation: 0, x: shape === 'O' ? 4 : 3, y: shape === 'I' ? -1 : 0 };
}

/** Moved by dx, dy, or null where it does not fit */
export function moved(board: Board, piece: Piece, dx: number, dy: number): Piece | null {
  const next = { ...piece, x: piece.x + dx, y: piece.y + dy };
  return fits(board, next) ? next : null;
}

// against a wall or another piece, a turn tries these shifts in turn
const KICKS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-2, 0],
  [2, 0],
];

/**
 * Turned a quarter (dir 1 clockwise, -1 back), shifted aside if needed; null where it cannot. The square never turns:
 * its items stay upright
 */
export function rotated(board: Board, piece: Piece, dir: 1 | -1): Piece | null {
  if (piece.shape === 'O') {
    return null;
  }
  const rotation = (piece.rotation + dir + 4) % 4;
  for (const [dx, dy] of KICKS) {
    const next = { ...piece, rotation, x: piece.x + dx, y: piece.y + dy };
    if (fits(board, next)) {
      return next;
    }
  }
  return null;
}

/** As low as it goes */
export function dropped(board: Board, piece: Piece): Piece {
  let lowest = piece;
  for (let next = moved(board, piece, 0, 1); next; next = moved(board, next, 0, 1)) {
    lowest = next;
  }
  return lowest;
}

/** Packs the piece in the board; false when part of it sticks out of the top: the bag does not close */
export function lock(board: Board, piece: Piece): boolean {
  let inside = true;
  for (const [x, y, sx, sy] of pieceCells(piece)) {
    if (y < 0) {
      inside = false;
    } else {
      board[y][x] = { shape: piece.shape, item: piece.item, rotation: piece.rotation, sx, sy };
    }
  }
  return inside;
}

export const fullRows = (board: Board) => board.flatMap((row, y) => (row.every(Boolean) ? [y] : []));

/** Without those rows, the rows above coming down */
export function removeRows(board: Board, rows: number[]): Board {
  const kept = board.filter((_, y) => !rows.includes(y));
  return [...Array.from({ length: rows.length }, () => Array<Cell | null>(COLS).fill(null)), ...kept];
}

/** Metres of ascent for 0 to 4 rows packed at once: four is a perfect pack */
export const METRES_FOR_ROWS = [0, 50, 120, 200, 400];

export type Stage = 'valley' | 'forest' | 'hut' | 'glacier' | 'ridge' | 'summit';

const STAGES: [from: number, stage: Stage][] = [
  [0, 'valley'],
  [300, 'forest'],
  [700, 'hut'],
  [1200, 'glacier'],
  [1800, 'ridge'],
  [2600, 'summit'],
];

export const stageOf = (metres: number): Stage => STAGES.filter(([from]) => metres >= from).pop()![1];

/** Seconds between two steps down: faster the higher */
export const fallInterval = (metres: number) => Math.max(0.12, 0.75 * 0.85 ** Math.floor(metres / 250));

/** For a piece of a shape with rare items (I, O): about one piece in 40 overall */
export const RARE_CHANCE = 1 / 12;

export interface Next {
  shape: Shape;
  item: number;
}

/**
 * The pieces to come: the seven shapes shuffled, then the seven again, so that the long one is never far; each with an
 * item at random among the usual ones of its shape, now and then a rare one
 */
export function createBag(random: () => number) {
  const queue: Next[] = [];

  function pickItem(shape: Shape) {
    const items = ITEMS[itemShape(shape)].map((item, index) => ({ rare: !!item.rare, index }));
    const rare = items.filter((item) => item.rare);
    const pool = rare.length && random() < RARE_CHANCE ? rare : items.filter((item) => !item.rare);
    return pool[Math.floor(random() * pool.length)].index;
  }

  function refill() {
    const shapes = [...SHAPE_NAMES];
    for (let i = shapes.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shapes[i], shapes[j]] = [shapes[j], shapes[i]];
    }
    queue.push(...shapes.map((shape) => ({ shape, item: pickItem(shape) })));
  }

  return {
    next(): Next {
      if (queue.length < 2) {
        refill();
      }
      return queue.shift()!;
    },
    /** The next one, shown in the lid */
    peek(): Next {
      if (queue.length < 1) {
        refill();
      }
      return queue[0];
    },
  };
}

export const isRare = (next: Next) => !!ITEMS[itemShape(next.shape)][next.item].rare;

/**
 * Where the marmot can bite from a side pocket: the cells packed against that side of the bag, the lowest first. It
 * nibbles one of them, leaving a hole
 */
export function marmotTargets(board: Board, side: 'left' | 'right') {
  const column = side === 'left' ? 0 : COLS - 1;
  const rows: number[] = [];
  for (let y = ROWS - 1; y >= 0; y--) {
    if (board[y][column]) {
      rows.push(y);
    }
  }
  return rows.map((y) => ({ x: column, y }));
}
