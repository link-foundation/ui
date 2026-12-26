import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFileSync } from 'node:fs';
import { listReleasePackagesSync } from '../scripts/workspace-packages.mjs';

import { checkManifest, checkSinglePackage } from '../scripts/check-single-package.mjs';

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
  for (const file of ['packages/ui-new/package.json', 'packages/ui-core/nested/package.json', 'examples/new/package.json', 'other/package.json']) {
    assert.throws(() => checkManifest(file, { private: true }), /unexpected npm package/);
  }
  assert.throws(() => checkManifest('examples/react/package.json', {}), /unexpected npm package/);
  for (const workspaces of [[], { packages: ['packages/*'] }]) {
    assert.throws(() => checkManifest('package.json', { name: '@link-foundation/ui', workspaces }), /workspaces/);
  }
  assert.throws(() => checkManifest('package.json', { name: '@link-foundation/ui', dependencies: {'@link-foundation/ui-core':'*'} }), /obsolete dependency/);
});
