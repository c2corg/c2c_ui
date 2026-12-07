import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { optimize } from 'svgo';
import { parseStringPromise } from 'xml2js';

const HEADER = '// Auto-generated file by generate-icons.ts\n\n';

const getTsTemplate = function (prefix: string, name: string, width: string, height: string, svgPathData: string) {
  return (
    HEADER +
    `import type { IconDefinition, IconName, IconPrefix } from '@fortawesome/fontawesome-svg-core';

export default {
  prefix: '${prefix}' as IconPrefix,
  iconName: '${name}' as IconName,
  icon: [
    ${width},
    ${height},
    [],
    '',
    '${svgPathData}',
  ],
} satisfies IconDefinition;
`
  );
};

const isDirectory = (source: string) => lstatSync(source).isDirectory();

/**
 * The path, shorter: coordinates rounded to about 1/1000 of the icon (2 decimals in a 14 or 16 px viewport, 1 in a 64
 * px one), relative commands, no useless ones. Not the arcs svgo makes of curves: they changed the shape of some icons
 * (quality/empty). The icons were half of their startup JS, and look the same
 */
// makeArcs false turns the arcs off (svgo tests params.makeArcs), which svgo's types don't allow
const noArcs = { makeArcs: false } as unknown as { makeArcs?: undefined };

const optimizePath = (width: string, height: string, d: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><path d="${d}"/></svg>`;
  const { data } = optimize(svg, {
    floatPrecision: Math.max(+width, +height) <= 16 ? 2 : 1,
    plugins: [{ name: 'preset-default', params: { overrides: { convertPathData: noArcs } } }],
  });
  const optimized = / d="([^"]+)"/.exec(data)?.[1];
  if (!optimized) {
    throw new Error(`svgo removed the path: ${d}`);
  }
  return optimized;
};

// the parts of the SVG files used: a single path, in a viewport of width x height
type Svg = { svg?: { $: { width: string; height: string }; path?: { $: { d: string } }[] } };

async function main() {
  const root = 'src/assets/font-awesome-custom/';

  for (const subDir of readdirSync(root + 'svg')) {
    if (isDirectory(path.join(root + 'svg', subDir))) {
      if (!existsSync(root + 'js/' + subDir)) {
        mkdirSync(root + 'js/' + subDir);
      }

      for (const file of readdirSync(root + 'svg/' + subDir)) {
        if (file.endsWith('.svg')) {
          const name = file.replace('.svg', '');
          const result: Svg = await parseStringPromise(readFileSync(root + 'svg/' + subDir + '/' + file));

          if (result && result.svg && result.svg.path) {
            writeFileSync(
              root + 'js/' + subDir + '/' + name + '.ts',
              getTsTemplate(
                subDir,
                name,
                result.svg.$.width,
                result.svg.$.height,
                optimizePath(result.svg.$.width, result.svg.$.height, result.svg.path[0].$.d)
              )
            );
            // eslint-disable-next-line no-console
            console.log('Done', subDir, name);
          } else {
            console.error('Fail', subDir, name);
          }
        }
      }
    }
  }
}

main();
