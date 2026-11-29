import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { sep } from 'node:path';
import { it } from 'node:test';
import { URL } from 'node:url';
import { themeFileUrls } from '../src/theme-file-urls.js';

it('maps every shipped LiNo theme file to its package-relative URL', async () => {
  const themes = new URL('../themes/', import.meta.url);
  const paths = (await readdir(themes, { recursive: true }))
    .filter((path) => path.endsWith('.lino'))
    .map((path) => path.replaceAll(sep, '/'))
    .sort();
  const expected = paths.map((path) => [path, new URL(path, themes).href]);
  const actual = Object.entries(themeFileUrls).map(([path, url]) => [
    path,
    url().href,
  ]);
  assert.deepEqual(
    actual,
    expected,
    'Run scripts/generate-theme-file-urls.mjs'
  );
});
