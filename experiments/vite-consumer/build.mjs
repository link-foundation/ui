import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const repo = fileURLToPath(new globalThis.URL('../../', import.meta.url));
const require = createRequire(
  path.join(repo, 'packages/ui-devmode/package.json')
);
const { build, preview } = await import(require.resolve('vite'));

/** Build real npm tarballs outside the workspace, without consumer aliases or transforms. */
export async function buildConsumer({
  inline = false,
  withDoubletsWeb = false,
} = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'ui-vite-consumer-'));
  const modules = path.join(root, 'node_modules');
  await mkdir(path.join(modules, '@link-foundation'), { recursive: true });
  const packed = new Set();
  async function pack(name) {
    if (packed.has(name)) {
      return;
    }
    packed.add(name);
    const dir = path.join(
      repo,
      'packages',
      name.replace('@link-foundation/', '')
    );
    const manifest = JSON.parse(
      await readFile(path.join(dir, 'package.json'), 'utf8')
    );
    const result = JSON.parse(
      execFileSync(
        'npm',
        ['pack', dir, '--ignore-scripts', '--json', '--pack-destination', root],
        { encoding: 'utf8' }
      )
    );
    const target = path.join(modules, name);
    await mkdir(target, { recursive: true });
    execFileSync('tar', [
      '-xzf',
      path.join(root, result[0].filename),
      '--strip-components=1',
      '-C',
      target,
    ]);
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      if (dependency.startsWith('@link-foundation/ui-')) {
        await pack(dependency);
      } else {
        const installed = path.join(dir, 'node_modules', dependency);
        if (existsSync(installed)) {
          const nested = path.join(target, 'node_modules', dependency);
          await mkdir(path.dirname(nested), { recursive: true });
          await symlink(installed, nested, 'junction');
        }
      }
    }
  }
  // The consumer imports ui-convert/browser directly for compatibility.
  await pack('@link-foundation/ui-convert');
  await pack('@link-foundation/ui-devmode');
  await pack('@link-foundation/ui-i18n');
  await pack('@link-foundation/ui-themes');
  // Reuse installed third-party dependencies; every UI package is unpacked, never linked.
  for (const name of await readdir(path.join(repo, 'node_modules'))) {
    if (
      name === '@link-foundation' ||
      (name === 'doublets-web' && !withDoubletsWeb) ||
      name.startsWith('.')
    ) {
      continue;
    }
    await symlink(
      path.join(repo, 'node_modules', name),
      path.join(modules, name),
      'junction'
    );
  }
  if (withDoubletsWeb) {
    // Installed-peer cases require the actual peer package.
    await readFile(path.join(modules, 'doublets-web/package.json'));
  }
  await writeFile(
    path.join(root, 'package.json'),
    '{"type":"module","private":true}'
  );
  await writeFile(
    path.join(root, 'index.html'),
    '<!doctype html><html lang="en"><title>External Vite consumer</title><body><main><h1 id="title">External application</h1><button id="open">Open inspector</button><div id="rendered"></div><p id="status" role="status">Ready</p></main><script type="module" src="/main.js"></script></body></html>'
  );
  await writeFile(
    path.join(root, 'main.js'),
    `
import { mountDocument } from '@link-foundation/ui-dom';
const mounted = mountDocument(document.querySelector('#rendered'), "greeting: text 'Mounted document'");
globalThis.mountedStore = mounted.store;
import { createLocalizer as rootLocalizer } from '@link-foundation/ui-i18n';
import { importDom } from '@link-foundation/ui-convert/browser';
import { createLocalizer, message, loadUiCatalogs } from '@link-foundation/ui-i18n/browser';
import { getMuiMapping, getSwiftuiMapping, loadTheme } from '@link-foundation/ui-themes';
globalThis.loadConsumerThemes = async () => {
  const [glass, material] = await Promise.all([loadTheme('glass'), loadTheme('material3')]);
  const [mui, swiftui] = await Promise.all([getMuiMapping(), getSwiftuiMapping()]);
  return {
    glassOpacity: glass.tokens.get('surface.opacity').value,
    materialType: material.tokens.get('type.body.medium').type,
    muiButton: mui.find((row) => row.component === 'Button')?.kind,
    swiftuiButton: swiftui.find((row) => row.name === 'Button')?.kind,
  };
};
globalThis.openInspector = async () => {
  try {
    if (rootLocalizer !== createLocalizer) throw new Error('Browser condition was not selected');
    const catalogs = await loadUiCatalogs();
    const localizer = createLocalizer({ catalogs, locale: 'en' });
    globalThis.consumerResult = { text: localizer.text(message('ui.dialog.close')), ids: [...importDom(document.querySelector('main')).tree.byId.keys()] };
    const { mountForeignDevMode } = await import('@link-foundation/ui-devmode/foreign');
    const { renderAgentInstruction } = await import('@link-foundation/ui-devmode/agent-instruction');
    globalThis.consumerResult.instruction = renderAgentInstruction({ repository: 'consumer' });
    globalThis.controller = await mountForeignDevMode();
    document.querySelector('#status').textContent = 'Inspector open';
  } catch (error) {
    document.querySelector('#status').textContent = error.message;
    throw error;
  }
};
document.querySelector('#open').onclick = globalThis.openInspector;
`
  );
  const warnings = [];
  try {
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      base: '/consumer/',
      build: {
        target: 'es2022',
        assetsInlineLimit: inline ? 100000 : 0,
        rollupOptions: { onwarn: (warning) => warnings.push(warning.message) },
      },
    });
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
  return {
    root,
    warnings,
    async serve() {
      return await preview({
        root,
        configFile: false,
        base: '/consumer/',
        appType: 'mpa',
        logLevel: 'silent',
        preview: { host: '127.0.0.1', port: 0 },
      });
    },
  };
}
