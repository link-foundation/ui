import assert from 'node:assert/strict';
import { it } from 'node:test';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listReleasePackagesSync } from '../scripts/workspace-packages.mjs';

import {
  checkManifest,
  checkSinglePackage,
} from '../scripts/check-single-package.mjs';

it('publishes just the root and shares implementations between entry points', async () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.deepEqual(listReleasePackagesSync(), [
    { dir: '.', name: '@link-foundation/ui', version, private: false },
  ]);
  const root = await import('@link-foundation/ui');
  assert.equal(root.parse, (await import('@link-foundation/ui/core')).parse);
  assert.equal(typeof root.parse, 'function');
  for (const entry of ['controls', 'charts', 'editor']) {
    assert.equal(
      await import(`@link-foundation/ui/${entry}`),
      await import(`@link-foundation/ui/components/${entry}`)
    );
  }
});

it('allows only the root and existing private tooling manifests', () => {
  checkSinglePackage();
  for (const file of [
    'packages/ui-new/package.json',
    'packages/ui-core/nested/package.json',
    'examples/new/package.json',
    'other/package.json',
  ]) {
    assert.throws(
      () => checkManifest(file, { private: true }),
      /unexpected npm package/
    );
  }
  assert.throws(
    () => checkManifest('examples/react/package.json', {}),
    /unexpected npm package/
  );
  for (const workspaces of [[], { packages: ['packages/*'] }]) {
    assert.throws(
      () =>
        checkManifest('package.json', {
          name: '@link-foundation/ui',
          workspaces,
        }),
      /workspaces/
    );
  }
  assert.throws(
    () =>
      checkManifest('package.json', {
        name: '@link-foundation/ui',
        dependencies: { '@link-foundation/ui-core': '*' },
      }),
    /obsolete dependency/
  );
});

it('detects both new local manifests and tracked manifests in ignored folders', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ui-package-'));
  const git = (...args) => execFileSync('git', args, { cwd });
  try {
    git('init', '--quiet');
    writeFileSync(join(cwd, 'package.json'), '{"name":"@link-foundation/ui"}');
    mkdirSync(join(cwd, 'examples/new'), { recursive: true });
    const path = 'examples/new/package.json';
    writeFileSync(join(cwd, path), '{"private":true}');
    assert.throws(() => checkSinglePackage(cwd), /examples\/new\/package.json/);
    writeFileSync(join(cwd, '.gitignore'), 'examples/\n');
    checkSinglePackage(cwd);
    git('add', '--force', path);
    assert.throws(() => checkSinglePackage(cwd), /examples\/new\/package.json/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
