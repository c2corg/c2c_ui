// The terrain shaded in the frame of a camera (CameraView.vue, the drawing in place of the picture of the camera): the
// shading of the panorama laid once on a sheet, a grey for each direction (the azimuths across, the angles above the
// horizontal down), then, at each move of the device, the direction of each pixel read in it. By the graphics card
// (WebGL), or without it by the processor, at half the size of the page: slower and softer, but there.

import type { Panorama } from './panorama';
import type { CameraFrame, Screen } from './panorama-camera';
import { columnGreys, DARK_PALETTE, LIGHT_PALETTE, RELIEF, terrainGreys } from './panorama-draw';

const RAD = Math.PI / 180;

export type ShadeTheme = 'light' | 'dark';
export const SHADE_PALETTES = { light: LIGHT_PALETTE, dark: DARK_PALETTE };

/** The angle of the top of the sheet (its bottom as far under the horizontal), and that between two rows (radians) */
export const SHEET_TOP = 60 * RAD;
const SHEET_STEP = 0.05 * RAD;

/**
 * The shading of a whole panorama, row by row from the top: `columns` × `rows` greys. Beyond its first and last rows,
 * the sky and the ground under the feet: as those rows. Where it is seen from, and the theme, tell it from another one
 */
export type TerrainSheet = {
  lon: number;
  lat: number;
  theme: ShadeTheme;
  columns: number;
  rows: number;
  greys: Uint8Array<ArrayBuffer>;
};

export function terrainSheet(panorama: Panorama, theme: ShadeTheme): TerrainSheet {
  const { lon, lat, columns } = panorama;
  const palette = SHADE_PALETTES[theme];
  const rows = Math.round((2 * SHEET_TOP) / SHEET_STEP);
  const shades = terrainGreys(panorama, palette, RELIEF);
  const greys = new Uint8Array(columns * rows).fill(palette.sky);
  const column = new Float32Array(rows);
  // a row at the angle of its middle
  const rowOf = (angle: number) => (SHEET_TOP - angle) / SHEET_STEP - 0.5;
  for (let c = 0; c < columns; c++) {
    if (panorama.offsets[c] === panorama.offsets[c + 1]) continue;
    columnGreys(panorama, shades, c, rowOf, column);
    const top = Math.max(0, Math.min(rows, Math.ceil(rowOf(panorama.skyline[c]))));
    for (let r = top; r < rows; r++) greys[r * columns + c] = Math.round(column[r]);
  }
  return { lon, lat, theme, columns, rows, greys };
}

/** Draws a sheet as the camera sees it, on its canvas */
export type TerrainRenderer = {
  setSheet: (sheet: TerrainSheet) => void;
  /** `screen` in pixels of the drawing over it, `ratio` of them for one of the page */
  draw: (frame: CameraFrame, screen: Screen, ratio: number) => void;
  dispose: () => void;
};

function resize(canvas: HTMLCanvasElement, width: number, height: number) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

// a triangle over the whole canvas, and the direction of the camera at each of its corners (straight between them)
const VERTEX = `#version 300 es
uniform mat3 frame;
uniform vec2 extent;
out vec3 direction;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  direction = frame * vec3(corner * extent, 1.0);
  gl_Position = vec4(corner, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D sheet;
uniform float top;
in vec3 direction;
out vec4 color;
void main() {
  float azimuth = atan(direction.x, direction.y);
  float angle = atan(direction.z, length(direction.xy));
  float grey = texture(sheet, vec2(azimuth / 6.283185307, (top - angle) / (2.0 * top))).r;
  color = vec4(vec3(grey), 1.0);
}`;

function webglRenderer(canvas: HTMLCanvasElement): TerrainRenderer | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  // (a sheet is 3600 wide)
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    // let go with the program
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [frameAt, extentAt] = [uniform('frame'), uniform('extent')];
  gl.uniform1f(uniform('top'), SHEET_TOP);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // round the turn; under and over the sheet, its last rows
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  return {
    setSheet({ columns, rows, greys }) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, columns, rows, 0, gl.RED, gl.UNSIGNED_BYTE, greys);
    },
    draw({ forward, right, up }, { width, height, focal }) {
      resize(canvas, width, height);
      gl.viewport(0, 0, width, height);
      gl.uniformMatrix3fv(frameAt, false, [...right, ...up, ...forward]);
      gl.uniform2f(extentAt, width / 2 / focal, height / 2 / focal);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
      // let go now, not when its canvas is collected
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

// pixels of the page for one drawn by the processor
const COARSE = 2;

/** The greys of `sheet` seen by the camera, into `pixels` (RGBA, `screen` its size) */
export function shadePixels(
  sheet: TerrainSheet,
  { forward, right, up }: CameraFrame,
  { width, height, focal }: Screen,
  pixels: Uint32Array
) {
  const { columns, rows, greys } = sheet;
  const perTurn = columns / (2 * Math.PI);
  const perRadian = rows / (2 * SHEET_TOP);
  for (let y = 0, i = 0; y < height; y++) {
    const b = (height / 2 - y - 0.5) / focal;
    for (let x = 0; x < width; x++, i++) {
      const a = (x + 0.5 - width / 2) / focal;
      const east = forward[0] + a * right[0] + b * up[0];
      const north = forward[1] + a * right[1] + b * up[1];
      const high = forward[2] + a * right[2] + b * up[2];
      let column = Math.floor(Math.atan2(east, north) * perTurn);
      if (column < 0) column += columns;
      const row = Math.floor((SHEET_TOP - Math.atan2(high, Math.sqrt(east * east + north * north))) * perRadian);
      const grey = greys[Math.max(0, Math.min(rows - 1, row)) * columns + Math.min(columns - 1, column)];
      pixels[i] = (255 << 24) | (grey * 0x010101);
    }
  }
}

function softwareRenderer(canvas: HTMLCanvasElement): TerrainRenderer | null {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return null;
  let sheet: TerrainSheet | null = null;
  let image: ImageData | null = null;
  return {
    setSheet: (next) => (sheet = next),
    draw(frame, screen, ratio) {
      if (!sheet) return;
      const scale = 1 / (COARSE * ratio);
      const [width, height] = [Math.ceil(screen.width * scale), Math.ceil(screen.height * scale)];
      resize(canvas, width, height);
      if (image?.width !== width || image.height !== height) image = context.createImageData(width, height);
      shadePixels(sheet, frame, { width, height, focal: screen.focal * scale }, new Uint32Array(image.data.buffer));
      context.putImageData(image, 0, 0);
    },
    dispose: () => undefined,
  };
}

/**
 * What draws on `canvas`: the graphics card, unless `software` is asked for. Null where it cannot: a canvas asked for
 * WebGL draws nothing else, another one is needed for the processor
 */
export const terrainRenderer = (canvas: HTMLCanvasElement, software: boolean): TerrainRenderer | null =>
  software ? softwareRenderer(canvas) : webglRenderer(canvas);
