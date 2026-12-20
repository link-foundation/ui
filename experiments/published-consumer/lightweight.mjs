// Run explicitly after publishing. The normal suite tests packed workspaces offline.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';

function checkConsumer(packages, imports, checkTree) {
  const cwd = mkdtempSync(join(tmpdir(), 'ui-public-'));
  const npm = (...args) =>
    execFileSync('npm', args, {
      cwd,
      shell: process.platform === 'win32',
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
      ...packages
    );
    const tree = npm('ls', '--omit=dev', '--all', '--json');
    console.log(npm('ls', '--omit=dev', '--depth=0'));
    checkTree?.(tree);
    execFileSync(process.execPath, ['--input-type=module', '-e', imports], {
      cwd,
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

it('loads lightweight public entries without the eleven dependencies from #333', () => {
  checkConsumer(
    [
      '@link-foundation/ui-controls@latest',
      '@link-foundation/ui-devmode@latest',
    ],
    `
      import { mountControls } from '@link-foundation/ui-controls';
      import { createSettingsPanel } from '@link-foundation/ui-controls/settings';
      import { buildNetwork } from '@link-foundation/ui-controls/links-view';
      import { mountForeignDevMode } from '@link-foundation/ui-devmode/foreign';
    `,
    (tree) => {
      assert.ok(
        JSON.parse(tree).dependencies['@link-foundation/ui-devmode']
          .dependencies['@link-foundation/ui-import-dom'],
        'expected the standalone DOM importer'
      );
      assert.doesNotMatch(
        tree,
        /"(@codemirror\/|@lezer\/|w3c-keyname"|d3-(scale|shape|interpolate|color|time|path)"|internmap"|@vue\/|estree-walker"|@link-foundation\/ui-convert")/u
      );
    }
  );
});

it('keeps the original public component entries available separately', () => {
  checkConsumer(
    ['@link-foundation/ui-components@latest'],
    `
    import { mountControls } from '@link-foundation/ui-components/controls';
    import { createSettingsPanel } from '@link-foundation/ui-components/settings';
    import { buildNetwork } from '@link-foundation/ui-components/links-view';
    import { createEditorEngine } from '@link-foundation/ui-components/editor';
    import { renderChartSvg } from '@link-foundation/ui-components/charts';
  `
  );
});
