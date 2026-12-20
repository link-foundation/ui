/** Publish subsets of ui-components from the same sources as the original entries. */
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { buildIcons } from './build-icons.mjs';
import { buildNetworkWorker } from './build-network-worker.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = resolve(root, 'packages/ui-components/src');
const files = {
  'ui-controls': [
    'controls',
    'settings',
    'links-view',
    'behavior',
    'a11y',
    'diagrams/layout-dagre.js',
    'embed',
    'layout/dom.js',
    'layout/page-links.js',
    'layout/scroll-navigation.js',
    'layout/scroll-navigation.d.ts',
    'layout/layer-manager.js',
    'overlays/list-popover.js',
    'overlays/position.js',
    'overlays/position.d.ts',
    'icons/brand.d.ts',
    'icons/index.d.ts',
    ...[
      'icon',
      'icon-registry',
      'own-icons',
      'presentation',
      'svg',
      'names',
    ].map((name) => `icons/${name}.js`),
    ...[
      'data',
      'chart-model',
      'activity-model',
      'activity-validation',
      'tag-cloud',
      'errors',
      'lino',
      'read',
      'small-model',
      'summary',
      'svg',
      'values',
    ].map((name) => `charts/${name}.js`),
    'charts/data.d.ts',
    'charts/index.d.ts',
    ...[
      'model',
      'documents-model',
      'documents-persistence',
      'lino-highlight',
      'lino-structure',
      'validate-lino',
    ].map((name) => `editor/${name}.js`),
    'editor/model.d.ts',
    'editor/index.d.ts',
  ],
  'ui-charts': ['charts', 'overlays/position.js'],
  'ui-editor': ['editor'],
};

export async function buildComponentPackage(name) {
  const dist = resolve(root, 'packages', name, 'dist');
  for (const file of files[name]) {
    cpSync(resolve(source, file), resolve(dist, file), { recursive: true });
  }
  if (name === 'ui-controls') {
    const { errors } = await buildIcons({
      root,
      out: resolve(dist, 'icons'),
      sets: ['brand'],
    });
    if (errors.length) {
      throw new Error(errors.join('\n'));
    }
    await buildNetworkWorker(root, dist);
  }
  if (name === 'ui-editor') {
    // Share control registration and behavior state with the host.
    for (const [directory, file, entry] of [
      ['controls', 'index', 'controls'],
      ['a11y', 'index', 'a11y'],
      ['layout', 'dom', 'layout/dom'],
    ]) {
      mkdirSync(resolve(dist, directory), { recursive: true });
      writeFileSync(
        resolve(dist, directory, `${file}.js`),
        `export * from '@link-foundation/ui-controls/${entry}';\n`
      );
    }
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await buildComponentPackage(process.argv[2]);
}
