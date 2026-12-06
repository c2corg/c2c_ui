// Pixel art of the hut games: sprites written as rows of palette characters, one character per pixel, '.' transparent

export type Palette = Record<string, string>;

export function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingEnabled = false;
  return { canvas, context };
}

/** Paints rows of palette characters at (x, y), mirrored left to right if asked */
export function paintRows(
  context: CanvasRenderingContext2D,
  rows: readonly string[],
  palette: Palette,
  x = 0,
  y = 0,
  mirror = false
) {
  const width = rows[0].length;
  rows.forEach((row, j) => {
    for (let i = 0; i < width; i++) {
      const colour = palette[row[i]];
      if (colour) {
        context.fillStyle = colour;
        context.fillRect(x + (mirror ? width - 1 - i : i), y + j, 1, 1);
      }
    }
  });
}

/** An offscreen canvas from rows of palette characters, with an optional 1 px outline */
export function makeSprite(rows: readonly string[], palette: Palette, outlineColour?: string): HTMLCanvasElement {
  const margin = outlineColour ? 1 : 0;
  const width = rows[0].length;
  const height = rows.length;
  const { canvas, context } = newCanvas(width + 2 * margin, height + 2 * margin);
  const isFilled = (i: number, j: number) => j >= 0 && j < height && i >= 0 && i < width && !!palette[rows[j][i]];

  if (outlineColour) {
    context.fillStyle = outlineColour;
    for (let j = -1; j <= height; j++) {
      for (let i = -1; i <= width; i++) {
        const touchesSprite = isFilled(i - 1, j) || isFilled(i + 1, j) || isFilled(i, j - 1) || isFilled(i, j + 1);
        if (!isFilled(i, j) && touchesSprite) {
          context.fillRect(i + margin, j + margin, 1, 1);
        }
      }
    }
  }
  paintRows(context, rows, palette, margin, margin);
  return canvas;
}
