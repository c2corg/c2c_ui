// The "Expert slopes" layer (c2corg/c2c_ui#5430): slope tiles computed on the GPU from our terrain tiles, the eSlope
// palette. A protocol serves them to a plain raster source, so that MapLibre keeps the tile management, the opacity, the
// blending (raster-layer-blend) and the draping in 3D. WebGL 2 or nothing: without it, the tiles fail.
import { addProtocol } from 'maplibre-gl';

import { terrainBitmap } from './map-3d-terrain';

export const SLOPES_PROTOCOL = 'c2c-slope';
const SIZE = 512;

/** The colours of a slope layer: [from this slope in degrees, colour], each up to the next one */
export type SlopePalette = [number, string][];

// the colours of eslo14 (CC0, https://github.com/eslopemap/eslope), from 20° to 65°+ in steps of our own: whole
// degrees only (paletteTable)
export const ESLOPE_PALETTE: SlopePalette = [
  [20, '#c0ffff'],
  [24, '#57ffff'],
  [27, '#00d3db'],
  [30, '#fffa32'],
  [33, '#ffc256'],
  [36, '#fd7100'],
  [39, '#ff0000'],
  [42, '#e958ff'],
  [46, '#a650ff'],
  [51, '#5e1eff'],
  [57, '#0000ff'],
  [65, '#aaaaaa'],
];

// the national slope layers, in the colours of their tiles. IGN France: 40-45° is a pure red there, not the crimson of
// its own legend, and 45° and more is one purple
export const IGN_SLOPES_PALETTE: SlopePalette = [
  [30, '#f1e70b'],
  [35, '#f86f21'],
  [40, '#f80000'],
  [45, '#cb87ba'],
];
export const SWISSTOPO_SLOPES_PALETTE: SlopePalette = [
  [30, '#f2e50a'],
  [35, '#f46f24'],
  [40, '#de055b'],
  [45, '#c889bb'],
  [50, '#4b4b4b'],
];

/** The palette of each slope layer (mapSlopeLayers), by its title: what the legend shows */
export const SLOPE_PALETTES: Record<string, SlopePalette> = {
  'Expert slopes': ESLOPE_PALETTE,
  'IGN Slopes': IGN_SLOPES_PALETTE,
  'SwissTopo Slopes': SWISSTOPO_SLOPES_PALETTE,
};

/**
 * The legend of the slopes, as in eslopemap but from 20° to 70° for every layer (the expert ones draw nothing under
 * 20°, the national ones under 30°)
 */
export const SLOPE_LEGEND_MIN = 20;
export const SLOPE_LEGEND_MAX = 70;
export const SLOPE_LEGEND_TICKS = Array.from(
  { length: (SLOPE_LEGEND_MAX - SLOPE_LEGEND_MIN) / 5 + 1 },
  (_, i) => SLOPE_LEGEND_MIN + i * 5
);
/** The labelled ticks: every 10° on a wide legend, 30°, 45° and 60° on a narrow one */
export const SLOPE_LEGEND_LABELS: Record<number, { wide: boolean; narrow: boolean }> = {
  20: { wide: true, narrow: false },
  30: { wide: true, narrow: true },
  40: { wide: true, narrow: false },
  45: { wide: false, narrow: true },
  50: { wide: true, narrow: false },
  60: { wide: true, narrow: true },
  70: { wide: true, narrow: false },
};

/** Where a slope is on the legend bar, in percent */
export function slopeLegendPercent(degrees: number): number {
  return ((degrees - SLOPE_LEGEND_MIN) * 100) / (SLOPE_LEGEND_MAX - SLOPE_LEGEND_MIN);
}

/** The CSS gradient of a legend bar: one flat band per step of the palette, empty under the first one */
export function slopeLegendGradient(palette: SlopePalette): string {
  const stops = palette.map(([from, color], i) => {
    const to = palette[i + 1]?.[0] ?? SLOPE_LEGEND_MAX;
    return `${color} ${slopeLegendPercent(from)}% ${slopeLegendPercent(to)}%`;
  });
  // said, else CSS extends the first colour to the start of the bar
  stops.unshift(`transparent 0% ${slopeLegendPercent(palette[0][0])}%`);
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

/** The colour of each degree from 0 to 90, RGBA: transparent under the first step */
export function paletteTable(): Uint8Array {
  const table = new Uint8Array(91 * 4);
  for (const [from, color] of ESLOPE_PALETTE) {
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    for (let degree = from; degree <= 90; degree++) table.set([...rgb, 255], degree * 4);
  }
  return table;
}

// The terrain tile and its 8 neighbours side by side in one texture (Horn's kernel reads 1 px across the borders); a
// missing neighbour continues the slope of the edge of the tile. Slope = atan(|gradient|), the ground size of a pixel by row.
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_dem;
uniform sampler2D u_palette;
uniform float u_z;
uniform float u_y;
uniform int u_missing;
out vec4 color;

float decode(ivec2 p) {
  vec3 c = texelFetch(u_dem, p, 0).rgb * 255.0;
  return c.r * 256.0 + c.g + c.b / 256.0 - 32768.0;
}

float elevation(ivec2 p) {
  ivec2 tile = p / ${SIZE};
  if (((u_missing >> (tile.y * 3 + tile.x)) & 1) == 0) return decode(p);
  // in a missing neighbour: the slope at the edge of the tile, extended
  ivec2 edge = clamp(p, ivec2(${SIZE}), ivec2(${2 * SIZE - 1}));
  return 2.0 * decode(edge) - decode(2 * edge - p);
}

void main() {
  // the framebuffer has its origin at the bottom, the tile images at the top
  ivec2 p = ivec2(int(gl_FragCoord.x), ${SIZE - 1} - int(gl_FragCoord.y)) + ${SIZE};
  float a = elevation(p + ivec2(-1, -1)), b = elevation(p + ivec2(0, -1)), c = elevation(p + ivec2(1, -1));
  float d = elevation(p + ivec2(-1, 0)), f = elevation(p + ivec2(1, 0));
  float g = elevation(p + ivec2(-1, 1)), h = elevation(p + ivec2(0, 1)), i = elevation(p + ivec2(1, 1));
  vec2 gradient = vec2((c + 2.0 * f + i) - (a + 2.0 * d + g), (g + 2.0 * h + i) - (a + 2.0 * b + c));
  float y = (u_y + (float(p.y - ${SIZE}) + 0.5) / ${SIZE}.0) / exp2(u_z);
  float latitude = atan(sinh(3.14159265 * (1.0 - 2.0 * y)));
  float pixel = 40075016.686 * cos(latitude) / (${SIZE}.0 * exp2(u_z));
  float slope = degrees(atan(length(gradient) / (8.0 * pixel)));
  color = texelFetch(u_palette, ivec2(min(int(slope), 90), 0), 0);
}`;

// one triangle over the whole tile
const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

type Renderer = (tiles: (ImageBitmap | null)[], z: number, y: number) => ImageBitmap;

function createRenderer(): Renderer {
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const gl = canvas.getContext('webgl2', { antialias: false });
  if (!gl) throw new Error('Expert slopes: no WebGL 2');
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Expert slopes: ${gl.getProgramInfoLog(program)}`);
  }
  gl.useProgram(program);
  const texture = (unit: number, uniform: string, width: number, height: number, data: Uint8Array | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.uniform1i(gl.getUniformLocation(program, uniform), unit);
  };
  texture(1, 'u_palette', 91, 1, paletteTable());
  texture(0, 'u_dem', 3 * SIZE, 3 * SIZE, null); // left bound to unit 0, filled by each tile
  // the elevations are encoded in the colours: not to be altered on upload
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const location = (name: string) => gl.getUniformLocation(program, name);
  return (tiles, z, y) => {
    let missing = 0;
    tiles.forEach((tile, i) => {
      if (tile)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % 3) * SIZE, Math.floor(i / 3) * SIZE, gl.RGBA, gl.UNSIGNED_BYTE, tile);
      else missing |= 1 << i;
    });
    gl.uniform1f(location('u_z'), z);
    gl.uniform1f(location('u_y'), y);
    gl.uniform1i(location('u_missing'), missing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas.transferToImageBitmap();
  };
}

let render: Renderer | undefined;

/** Registers the protocol of the slope tiles: c2c-slope://{z}/{x}/{y} */
export function registerSlopesProtocol(): void {
  addProtocol(SLOPES_PROTOCOL, async ({ url }, { signal }) => {
    const [z, x, y] = url.slice(`${SLOPES_PROTOCOL}://`.length).split('/').map(Number);
    const center = await terrainBitmap(z, x, y);
    // none at this zoom: MapLibre then shows the parent tile, as for the terrain
    if (!center) throw Object.assign(new Error(`no terrain tile ${z}/${x}/${y}`), { status: 404 });
    const n = 2 ** z;
    const tiles = await Promise.all(
      [-1, 0, 1].flatMap((dy) =>
        [-1, 0, 1].map((dx) =>
          dx === 0 && dy === 0
            ? center
            : y + dy < 0 || y + dy >= n
              ? null
              : terrainBitmap(z, (x + dx + n) % n, y + dy).catch(() => null)
        )
      )
    );
    signal.throwIfAborted();
    render ??= createRenderer();
    return { data: render(tiles, z, y) };
  });
}
