// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

import type { Plugin } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import precompressPlugin from './vite-plugin-precompress.ts';

describe('precompress plugin', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'precompress-'));
    mkdirSync(join(dir, 'assets'));
  });

  afterEach(() => rmSync(dir, { recursive: true }));

  // the files of the bundle, written in the build directory, then the plugin
  const build = async (files: Record<string, string | Buffer>) => {
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(dir, name), content);
    }
    const { writeBundle } = precompressPlugin() as Plugin & { writeBundle: (...args: unknown[]) => Promise<void> };
    await writeBundle({ dir }, Object.fromEntries(Object.keys(files).map((name) => [name, {}])));
  };

  it('writes a Brotli copy of the text files, the same once decompressed', async () => {
    const js = 'export const messages = ["Save", "Cancel"];\n'.repeat(100);
    const svg = `<svg>${'<path d="M0 0L10 10" />'.repeat(100)}</svg>`;
    await build({
      'assets/index-a.js': js,
      'assets/worker-b.mjs': js,
      'assets/index-c.css': `.a { color: red; }\n`.repeat(100),
      'assets/translations-fr-d.json': JSON.stringify({ a: 'Enregistrer '.repeat(200) }),
      'assets/icon-e.svg': svg,
    });

    expect(brotliDecompressSync(readFileSync(join(dir, 'assets/index-a.js.br'))).toString()).toBe(js);
    expect(brotliDecompressSync(readFileSync(join(dir, 'assets/icon-e.svg.br'))).toString()).toBe(svg);
    for (const name of ['worker-b.mjs', 'index-c.css', 'translations-fr-d.json']) {
      expect(existsSync(join(dir, 'assets', `${name}.br`))).toBe(true);
    }
  });

  it('leaves the small files, the other types and the files that would not be smaller', async () => {
    await build({
      'assets/small-a.js': 'export default 1;',
      'assets/index-b.js.map': '{"mappings":"AAAA"}'.repeat(100),
      'assets/photo-c.png': Buffer.alloc(5000),
      // random: no smaller compressed
      'assets/random-d.json': Buffer.from(Array.from({ length: 5000 }, () => Math.floor(Math.random() * 256))),
    });

    for (const name of ['small-a.js', 'index-b.js.map', 'photo-c.png', 'random-d.json']) {
      expect(existsSync(join(dir, 'assets', `${name}.br`))).toBe(false);
    }
  });
});
