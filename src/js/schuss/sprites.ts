// Pixel art of the Schuss game (SchussView.vue): sprites drawn from rows of palette characters, and the crevasses and
// cliffs drawn pixel by pixel with a mask of the pixels that end a run

// One character per pixel; '.' is transparent
const PALETTE: Record<string, string> = {
  g: '#1d5b3b', // dark pine green
  G: '#2e8b57', // pine green
  w: '#ffffff', // snow on branches, pompom, fangs
  t: '#6b4423', // trunk
  s: '#d3e0ee', // shadow on snow
  d: '#454c59', // dark rock
  L: '#cfd5dd', // lit rock
  l: '#8e96a3', // rock
  h: '#ffcc2f', // hat
  f: '#f0c49c', // face
  j: '#d8312a', // jacket
  b: '#22345f', // trousers
  p: '#3c3c46', // poles
  F: '#cfdde9', // yeti fur
  e: '#a6b7c6', // yeti fur shade
  x: '#1a1a22', // yeti mouth
  R: '#e03b3b', // yeti eyes
};

export const SKI_COLOUR = '#1a1a22';
export const SKI_TIP_COLOUR = '#d8312a';
export const TRACK_COLOUR = '#d9e4ef';
export const SHADOW_COLOUR = PALETTE.s;
export const POLE_COLOUR = PALETTE.p;

function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext('2d')! };
}

/** An offscreen canvas from rows of palette characters, with an optional 1 px outline */
export function makeSprite(rows: string[], outlineColour?: string): HTMLCanvasElement {
  const margin = outlineColour ? 1 : 0;
  const width = rows[0].length;
  const height = rows.length;
  const { canvas, context } = newCanvas(width + 2 * margin, height + 2 * margin);
  const isFilled = (i: number, j: number) => j >= 0 && j < height && i >= 0 && i < width && !!PALETTE[rows[j][i]];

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

  rows.forEach((row, j) => {
    [...row].forEach((char, i) => {
      if (PALETTE[char]) {
        context.fillStyle = PALETTE[char];
        context.fillRect(i + margin, j + margin, 1, 1);
      }
    });
  });

  return canvas;
}

export function makeSprites() {
  return {
    tree: makeSprite([
      '.....g.....',
      '....gwg....',
      '....gGg....',
      '...gwGwg...',
      '...gGGGg...',
      '..gwGGGwg..',
      '..gGGgGGg..',
      '.gwGGGGGwg.',
      '.gGGgGgGGg.',
      'gwGGGGGGGwg',
      '.ggGGGGGgg.',
      '.....t.....',
      '.....t.....',
      '...sssss...',
    ]),
    smallTree: makeSprite([
      '....g....',
      '...gwg...',
      '...gGg...',
      '..gwGwg..',
      '..gGGGg..',
      '.gwGGGwg.',
      '.gGGgGGg.',
      'gwGGGGGwg',
      '.ggGGGgg.',
      '....t....',
      '....t....',
      '..sssss..',
    ]),
    rock: makeSprite(['...ddd...', '..dLLld..', '.dLLllld.', 'dLlllllld', '.ddddddd.', '..sssss..']),
    stone: makeSprite(['.dLd..', 'dLlld.', 'ddddd.', '.ssss.']),
    // seen from above, facing downhill; the skis are drawn apart
    skier: makeSprite(['...w...', '..hhh..', '..fff..', '.jjjjj.', 'jjjjjjj', 'p.jjj.p', 'p.bbb.p', '..b.b..']),
    fallenSkier: makeSprite(['.....p....', 'bb.jjjjjfh', 'bb.jjjjjfh', '....p....w']),
    // two walking frames
    yeti: [
      makeSprite(
        [
          '.....FFFF.....',
          '....FFFFFF....',
          '...FFRFFRFF...',
          '...FxwxxwxF...',
          '..FFFFFFFFFF..',
          '.FFeFFFFFFeFF.',
          'FF.FFFFFFFF.FF',
          'F..FFeFFeFF..F',
          'e..FFFFFFFF..e',
          '...FFFFFFFF...',
          '...FFF..FFF...',
          '..eeee..FFF...',
          '........eeee..',
        ],
        '#3d5a80'
      ),
      makeSprite(
        [
          '.....FFFF.....',
          '....FFFFFF....',
          '...FFRFFRFF...',
          '...FxwxxwxF...',
          '..FFFFFFFFFF..',
          '.FFeFFFFFFeFF.',
          '.FFFFFFFFFFFF.',
          'FF.FFeFFeFF.FF',
          'e..FFFFFFFF..e',
          '...FFFFFFFF...',
          '...FFF..FFF...',
          '...FFF..eeee..',
          '..eeee........',
        ],
        '#3d5a80'
      ),
    ],
  };
}

export type Sprites = ReturnType<typeof makeSprites>;

/** A sprite with the pixels that end a run */
export interface MaskedSprite {
  sprite: HTMLCanvasElement;
  width: number;
  height: number;
  mask: Uint8Array;
}

type SetPixel = (x: number, y: number, colour: string, endsRun?: boolean) => void;

function makeMasked(width: number, height: number, paint: (setPixel: SetPixel) => void): MaskedSprite {
  const { canvas, context } = newCanvas(width, height);
  const mask = new Uint8Array(width * height);
  paint((x, y, colour, endsRun = false) => {
    if (x < 0 || y < 0 || x >= width || y >= height) {
      return;
    }
    context.fillStyle = colour;
    context.fillRect(x, y, 1, 1);
    mask[y * width + x] = endsRun ? 1 : 0;
  });
  return { sprite: canvas, width, height, mask };
}

/**
 * A jagged crack that wanders up or down. From above the upper wall is in shadow and the lower wall is lit turquoise
 * ice. Only the dark inside ends a run. With a bridge, the middle is a sagging snow bridge, safe to cross
 */
function paintSlit(
  setPixel: SetPixel,
  random: () => number,
  startX: number,
  length: number,
  centreY: number,
  height: number,
  withBridge = false
) {
  let lineY = centreY;
  const drift = random() < 0.5 ? -1 : 1;

  for (let i = 0; i < length; i++) {
    if (i % 3 === 0 && random() < 0.55) {
      lineY += random() < 0.7 ? drift : -drift;
    }
    lineY = Math.max(3, Math.min(height - 4, lineY));

    const distanceToEnd = Math.min(i, length - 1 - i);
    const halfDepth = distanceToEnd < 1 ? 0 : distanceToEnd < 4 ? 1 : 2;
    const x = startX + i;
    const distanceToMiddle = Math.abs(i - length / 2);

    if (withBridge && distanceToMiddle < 3) {
      setPixel(x, lineY - 1, '#d4e3f0');
      setPixel(x, lineY, '#eef4f9');
      if (distanceToMiddle >= 2) {
        setPixel(x, lineY - 2, '#9cc8e6');
        setPixel(x, lineY + 1, '#9cc8e6');
      }
      continue;
    }

    if (halfDepth === 0) {
      setPixel(x, lineY, '#5d86ad'); // hairline tip
      continue;
    }

    setPixel(x, lineY - halfDepth - 1, '#dbe6f1'); // snow lip
    for (let y = lineY - halfDepth; y < lineY + halfDepth; y++) {
      const isUpperWall = y === lineY - halfDepth;
      const isLowerWall = y === lineY + halfDepth - 1;
      setPixel(x, y, isUpperWall ? '#1b3f6b' : isLowerWall ? '#5fb6d9' : '#08182e', true);
    }
    setPixel(x, lineY + halfDepth, '#bfe4f2'); // glow on the snow below
  }
}

/** Half the time three staggered short cracks (a crevasse field), half the time one crack with a snow bridge */
export function makeCrevasse(width: number, random: () => number): MaskedSprite {
  if (random() < 0.5) {
    return makeMasked(width, 16, (setPixel) => {
      const crackLength = Math.round(width * 0.45);
      const goesUpRight = random() < 0.5;
      for (let crack = 0; crack < 3; crack++) {
        const step = goesUpRight ? 2 - crack : crack;
        paintSlit(setPixel, random, Math.floor((step * (width - crackLength)) / 2), crackLength, 4 + crack * 4, 16);
      }
    });
  }
  return makeMasked(width, 12, (setPixel) => paintSlit(setPixel, random, 0, width, 6, 12, true));
}

export const CLIFF_HEIGHT = 14;

const CLIFF_COLOURS = {
  snow: '#ffffff',
  lip: '#dbe6f1',
  shadow: '#c3d2e2',
  lit: '#8f857a',
  face: '#6b6259',
  dark: '#4a433d',
};

/**
 * A band of rock blocks of different sizes, each with a snow cap, lit on its left side and dark on its right, lower
 * towards a tapered end (the side of the passage). The whole rock ends a run
 */
export function makeCliff(width: number, taperLeft: boolean, taperRight: boolean, random: () => number): MaskedSprite {
  return makeMasked(width, CLIFF_HEIGHT, (setPixel) => {
    const maxBlockHeight = CLIFF_HEIGHT - 4;
    let x = 0;
    while (x < width) {
      const blockWidth = 4 + Math.floor(random() * 5);
      const top = Math.floor(random() * 3);
      const centre = x + blockWidth / 2;
      const toTaperedEnd = Math.min(taperLeft ? centre : Infinity, taperRight ? width - centre : Infinity);
      // some blocks stand tall, others are low steps
      const ownHeight = maxBlockHeight - top - Math.floor(random() * 5);
      const blockHeight = Math.max(3, Math.min(ownHeight, Math.floor(3 + toTaperedEnd * 0.6)));
      // a horizontal crack across some blocks
      const crackY = random() < 0.4 ? top + 2 + Math.floor(random() * Math.max(1, blockHeight - 3)) : -1;

      for (let i = 0; i < blockWidth && x + i < width; i++) {
        const column = x + i;
        setPixel(column, top, CLIFF_COLOURS.snow, true);
        for (let y = top + 1; y < top + blockHeight; y++) {
          let colour = i === 0 || y === top + 1 ? CLIFF_COLOURS.lit : CLIFF_COLOURS.face;
          if (i === blockWidth - 1 || (y === crackY && i > 0) || random() < 0.05) {
            colour = CLIFF_COLOURS.dark;
          }
          setPixel(column, y, colour, true);
        }
        setPixel(column, top + blockHeight, CLIFF_COLOURS.shadow);
        setPixel(column, top + blockHeight + 1, CLIFF_COLOURS.lip);
      }
      x += blockWidth;
    }
  });
}

/** Snow: a 64 px tile with sparse speckles, repeated and scrolled */
export function makeSnowTile(random: () => number): HTMLCanvasElement {
  const { canvas, context } = newCanvas(64, 64);
  context.fillStyle = '#f3f7fb';
  context.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 70; i++) {
    context.fillStyle = random() < 0.6 ? '#e2ebf4' : '#ffffff';
    context.fillRect(Math.floor(random() * 64), Math.floor(random() * 64), random() < 0.25 ? 2 : 1, 1);
  }
  return canvas;
}
