import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { it, expect } from 'test-anywhere';

it('installs only the localization runtime and runs both public entries offline', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ui-i18n-'));
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  function npm(...args) {
    return execFileSync(
      'npm',
      [...args, '--ignore-scripts', '--offline', '--silent'],
      {
        cwd,
        encoding: 'utf8',
        shell: process.platform === 'win32',
      }
    ).trim();
  }
  function pack(dir) {
    return `file:./${npm('pack', resolve(root, dir))}`;
  }
  try {
    // Resolve the two production dependencies from this checkout, without
    // touching the registry or linking back into the workspace.
    const name = '@link-foundation/ui-i18n';
    const manifest = {
      private: true,
      dependencies: { [name]: pack('packages/ui-i18n') },
      overrides: {
        '@link-foundation/ui-core': pack('packages/ui-core'),
        'links-notation': pack('node_modules/links-notation'),
      },
    };
    writeFileSync(join(cwd, 'package.json'), JSON.stringify(manifest));
    npm('install', '--omit=dev', '--no-audit', '--no-fund');
    const { packages } = JSON.parse(
      readFileSync(join(cwd, 'package-lock.json'), 'utf8')
    );
    expect(Object.keys(packages).sort()).toEqual([
      '',
      'node_modules/@link-foundation/ui-core',
      'node_modules/@link-foundation/ui-i18n',
      'node_modules/links-notation',
    ]);
    execFileSync(
      'node',
      [
        '--input-type=module',
        '-e',
        `
      import assert from 'node:assert/strict';
      import { URL, fileURLToPath } from 'node:url';
      import { loadCatalogDir, UI_LOCALES_URL } from '@link-foundation/ui-i18n';
      const catalogs = await loadCatalogDir(fileURLToPath(UI_LOCALES_URL));
      for (const entry of ['@link-foundation/ui-i18n', '@link-foundation/ui-i18n/browser']) {
        const { createLocalizer, message } = await import(entry);
        const localizer = createLocalizer({ catalogs, locale: 'en' });
        assert.equal(localizer.text(message('ui.dialog.close')), 'Close');
      }
    `,
      ],
      { cwd }
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it('ships the pinned lino-i18n runtime sources unchanged', () => {
  const upstream = import.meta.resolve('lino-i18n/browser');
  for (const module of [
    'catalogs',
    'compatibility',
    'format',
    'i18n',
    'intl',
    'loaders',
  ]) {
    const source = new URL(`./${module}.js`, upstream);
    const copy = new URL(
      `../src/vendor/lino-i18n/${module}.js`,
      import.meta.url
    );
    expect(readFileSync(copy, 'utf8').replaceAll('\r\n', '\n')).toBe(
      readFileSync(source, 'utf8')
    );
  }
});
