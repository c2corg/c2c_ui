import { describe, expect, it } from 'vitest';

import { ITEMS } from './gear';
import {
  type Board,
  COLS,
  createBag,
  dropped,
  emptyBoard,
  fallInterval,
  fits,
  fullRows,
  isRare,
  lock,
  marmotTargets,
  moved,
  pieceCells,
  removeRows,
  ROTATIONS,
  rotated,
  ROWS,
  SHAPE_NAMES,
  spawnPiece,
  stageOf,
} from './rules';

const cell = { shape: 'O', item: 0, rotation: 0, sx: 0, sy: 0 } as const;

/** A board with these rows filled from the bottom, but for the given holes ('.' in a row of '#') */
function boardOf(...rows: string[]): Board {
  const board = emptyBoard();
  rows.forEach((row, i) => {
    const y = ROWS - rows.length + i;
    [...row].forEach((char, x) => (board[y][x] = char === '#' ? { ...cell } : null));
  });
  return board;
}

/** A random source that plays back these numbers, then 0 */
const sequence =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;

describe('Barda rules', () => {
  it('has 4 cells in every orientation of every shape, turning back to the start', () => {
    for (const shape of SHAPE_NAMES) {
      expect(ROTATIONS[shape]).toHaveLength(4);
      ROTATIONS[shape].forEach((cells) => expect(cells).toHaveLength(4));
    }
    // T, head up: three cells on top, one under the middle
    expect(ROTATIONS.T[0]).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
    ]);
  });

  it('spawns in the middle at the top, where it fits on an empty board', () => {
    for (const shape of SHAPE_NAMES) {
      const piece = spawnPiece(shape, 0);
      expect(fits(emptyBoard(), piece)).toBe(true);
      const xs = pieceCells(piece).map(([x]) => x);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(3);
      expect(Math.max(...xs)).toBeLessThanOrEqual(6);
    }
  });

  it('keeps pieces between the walls and on the floor', () => {
    const board = emptyBoard();
    let piece = spawnPiece('O', 0);
    while (moved(board, piece, -1, 0)) {
      piece = moved(board, piece, -1, 0)!;
    }
    expect(piece.x).toBe(0);
    expect(moved(board, { ...piece, x: COLS - 2 }, 1, 0)).toBeNull();
    expect(dropped(board, piece).y).toBe(ROWS - 2);
  });

  it('lands on packed gear', () => {
    const board = boardOf('..........', '#.........');
    // nothing at x 4 and 5: the square goes down to the floor
    expect(dropped(board, spawnPiece('O', 0)).y).toBe(ROWS - 2);
    const onTop = dropped(board, { ...spawnPiece('O', 0), x: 0 });
    expect(onTop.y).toBe(ROWS - 3);
  });

  it('never turns the square, so its items stay upright', () => {
    expect(rotated(emptyBoard(), spawnPiece('O', 0), 1)).toBeNull();
  });

  it('turns four times back to the start, and kicks off a wall', () => {
    const board = emptyBoard();
    let piece = { ...spawnPiece('T', 0), y: 5 };
    for (let i = 0; i < 4; i++) {
      piece = rotated(board, piece, 1)!;
    }
    expect(piece.rotation).toBe(0);
    expect(rotated(board, piece, -1)!.rotation).toBe(3);

    // the long one standing against the right wall turns flat by moving left
    const standing = { shape: 'I' as const, item: 0, rotation: 1, x: COLS - 3, y: 5 };
    expect(fits(board, standing)).toBe(true);
    const flat = rotated(board, standing, 1)!;
    expect(flat).not.toBeNull();
    expect(Math.max(...pieceCells(flat).map(([x]) => x))).toBe(COLS - 1);
  });

  it('packs cells with the part of the picture they show, and tells when the bag does not close', () => {
    const board = emptyBoard();
    const piece = dropped(board, spawnPiece('J', 2));
    expect(lock(board, piece)).toBe(true);
    expect(board[ROWS - 2][3]).toEqual({ shape: 'J', item: 2, rotation: 0, sx: 0, sy: 0 });
    expect(board[ROWS - 1][5]).toEqual({ shape: 'J', item: 2, rotation: 0, sx: 2, sy: 1 });

    expect(lock(emptyBoard(), { ...spawnPiece('O', 0), y: -1 })).toBe(false);
  });

  it('clears full rows and brings the rest down', () => {
    const board = boardOf('#.........', '##########', '#########.', '##########');
    expect(fullRows(board)).toEqual([ROWS - 3, ROWS - 1]);
    const after = removeRows(board, fullRows(board));
    expect(after).toHaveLength(ROWS);
    expect(after[ROWS - 1].filter(Boolean)).toHaveLength(9);
    expect(after[ROWS - 2][0]).not.toBeNull();
    expect(after[ROWS - 3].every((c) => c === null)).toBe(true);
  });

  it('climbs through the stages, faster the higher', () => {
    expect(stageOf(0)).toBe('valley');
    expect(stageOf(299)).toBe('valley');
    expect(stageOf(300)).toBe('forest');
    expect(stageOf(2600)).toBe('summit');
    expect(stageOf(99999)).toBe('summit');
    expect(fallInterval(0)).toBe(0.75);
    expect(fallInterval(1000)).toBeLessThan(fallInterval(500));
    expect(fallInterval(99999)).toBe(0.12);
  });

  it('deals the seven shapes in each round of seven', () => {
    const bag = createBag(() => 0.5);
    for (let round = 0; round < 3; round++) {
      const shapes = Array.from({ length: 7 }, () => bag.next().shape);
      expect(new Set(shapes).size).toBe(7);
    }
  });

  it('shows the next piece before dealing it', () => {
    const bag = createBag(() => 0.3);
    const next = bag.peek();
    expect(bag.next()).toEqual(next);
  });

  it('draws a rare item only now and then', () => {
    // shuffle at 0 then, for each piece, the rare draw then the item draw
    const usual = createBag(sequence(...Array<number>(6).fill(0), ...Array<number>(14).fill(0.5)));
    const all = Array.from({ length: 7 }, () => usual.next());
    expect(all.some(isRare)).toBe(false);

    const lucky = createBag(() => 0);
    const pieces = Array.from({ length: 7 }, () => lucky.next());
    const rare = pieces.filter(isRare);
    expect(rare.map(({ shape }) => shape).sort()).toEqual(['I', 'O']);
    for (const { shape, item } of rare) {
      expect(ITEMS[shape as 'I' | 'O'][item].rare).toBe(true);
    }
  });

  it('lets the marmot reach the gear against the side of the bag, the lowest first', () => {
    const board = boardOf('#........#', '.........#', '#.........');
    expect(marmotTargets(board, 'left')).toEqual([
      { x: 0, y: ROWS - 1 },
      { x: 0, y: ROWS - 3 },
    ]);
    expect(marmotTargets(board, 'right').map(({ y }) => y)).toEqual([ROWS - 2, ROWS - 3]);
    expect(marmotTargets(emptyBoard(), 'left')).toEqual([]);
  });
});
