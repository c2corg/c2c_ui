/*
 * Brotli copies of the text files of the build (JS, CSS, JSON, SVG), next to them: <file>.br, at the highest quality
 * (11), too slow to compress each response with. Nginx serves them as they are to the browsers accepting Brotli
 * (brotli_static: docker/nginx.conf), about 15% smaller than its gzip. The others get gzip, compressed by nginx as
 * before (a gzip -9 copy would only be 0.3% smaller than its gzip -6). The files of public/ are not compressed.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

import type { Plugin } from 'vite';

const brotli = promisify(brotliCompress);

// as gzip_min_length in docker/nginx.conf: smaller files are sent as they are
const MIN_SIZE = 1100;
const COMPRESSIBLE = /\.(m?js|css|json|svg)$/;

export function compress(content: Buffer): Promise<Buffer> {
  return brotli(content, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
      [constants.BROTLI_PARAM_SIZE_HINT]: content.length,
    },
  });
}

export default function precompressPlugin(): Plugin {
  return {
    name: 'c2c-precompress',
    apply: 'build',
    // the files written: compressed on the libuv thread pool, in parallel
    async writeBundle({ dir }, bundle) {
      if (!dir) {
        return;
      }
      await Promise.all(
        Object.keys(bundle)
          .filter((fileName) => COMPRESSIBLE.test(fileName))
          .map(async (fileName) => {
            const path = join(dir, fileName);
            const content = await readFile(path);
            if (content.length < MIN_SIZE) {
              return;
            }
            const br = await compress(content);
            // nginx serves the copy whenever there is one: only a smaller one
            if (br.length < content.length) {
              await writeFile(`${path}.br`, br);
            }
          })
      );
    },
  };
}
