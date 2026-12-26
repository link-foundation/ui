import { runNpm } from '../../tests/helpers/npm.js';
// Run explicitly after publishing. The normal suite tests a packed release offline.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';

function checkConsumer(imports) {
  const cwd = mkdtempSync(join(tmpdir(), 'ui-public-'));
  const npm = (...args) =>
    runNpm(args, {
      cwd,
      encoding: 'utf8',
    });
  try {
    writeFileSync(join(cwd, 'package.json'), '{"private":true}');
    writeFileSync(
      join(cwd, '.npmrc'),
      '@link-foundation:registry=https://registry.npmjs.org/\n'
    );
    npm(
      'install',
      '--registry=https://registry.npmjs.org/',
      '--ignore-scripts',
      '--omit=dev',
      '--prefer-online',
      '--no-audit',
      '--no-fund',
      '@link-foundation/ui@latest'
    );
    const tree = npm('ls', '--omit=dev', '--all', '--json');
    console.log(npm('ls', '--omit=dev', '--depth=0'));
    assert.deepEqual(Object.keys(JSON.parse(tree).dependencies), [
      '@link-foundation/ui',
    ]);
    execFileSync(process.execPath, ['--input-type=module', '-e', imports], {
      cwd,
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

it('loads all component entries from one public release', () => {
  checkConsumer(`
    import { mountControls } from '@link-foundation/ui/controls';
    import { createSettingsPanel } from '@link-foundation/ui/controls/settings';
    import { buildNetwork } from '@link-foundation/ui/controls/links-view';
    import { mountForeignDevMode } from '@link-foundation/ui/devmode/foreign';
    import { createEditorEngine } from '@link-foundation/ui/components/editor';
    import { renderChartSvg } from '@link-foundation/ui/components/charts';
  `);
});
