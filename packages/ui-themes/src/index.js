/** Shipped themes remain LiNo data, loaded in browsers or Node without a build. */
import { readThemeFile } from './mapping.js';
import { FLUENT_FILES } from './fluent2/names.js';
export { fluentThemeFromBrand, fluentBrandRamp } from './fluent2/brand.js';
export { loadMapping, mappingMarkdown } from './mapping.js';
export { readMapping } from './mapping.js';
export { getMuiMapping } from './material3/mapping.js';
export { materialThemeFromSeed } from './material3/seed.js';
export { muiThemeToLino } from './material3/mui.js';
import { classicThemes } from './classic/catalog.js';
import { loadThemes, resolveTheme } from '@link-foundation/ui/tokens/themes';

const catalog = ['base', 'material3', 'fluent2', 'hig', 'hig-ios', 'hig-macos']
  .map((id) => ({ id, kind: 'palette' }))
  .concat(classicThemes.map(({ id, kind = 'palette' }) => ({ id, kind })));

export function listThemes({ metadata = false } = {}) {
  return catalog.map((entry) => (metadata ? { ...entry } : entry.id));
}

// Share source reads within one runtime, while resolving a fresh theme per caller.
let registryPromise;
async function registry() {
  const paths = [
    'base/theme.lino',
    ...FLUENT_FILES.map((name) => `fluent2/${name}.lino`),
    ...[
      'colors',
      'type',
      'shape',
      'elevation',
      'motion',
      'styles',
      'templates',
      'theme',
    ].map((name) => `material3/${name}.lino`),
    ...[
      'colors',
      'type',
      'shape',
      'spacing',
      'motion',
      'materials',
      'styles',
      'templates',
      'theme',
    ].map((name) => `hig/${name}.lino`),
    'hig-ios/theme.lino',
    'hig-macos/theme.lino',
    ...new Set(classicThemes.map((t) => t.path)),
  ];
  const texts = await Promise.all(paths.map(readThemeFile));
  const { themes, diagnostics } = loadThemes(texts.join('\n'));
  if (diagnostics.some((d) => d.severity === 'error')) {
    throw new Error(diagnostics.map((d) => d.message).join('; '));
  }
  return new Map(themes.map((t) => [t.id, t]));
}
/** @param {string} id
 * @param {{basePalette?: string}} [options]
 * @returns {Promise<import('@link-foundation/ui/tokens/themes').Theme>} */
export async function loadTheme(id, { basePalette } = {}) {
  const entry = catalog.find((item) => item.id === id);
  if (!entry) {
    throw new RangeError(`Unknown theme: ${id}`);
  }
  if (
    basePalette !== undefined &&
    (entry.kind !== 'overlay' ||
      !catalog.some(
        (item) => item.id === basePalette && item.kind === 'palette'
      ))
  ) {
    throw new RangeError(
      'Composition requires an overlay and a known base palette'
    );
  }
  registryPromise ??= registry().catch((error) => {
    registryPromise = undefined;
    throw error;
  });
  const themes = await registryPromise;
  if (basePalette === undefined) {
    return resolveTheme(themes, id);
  }
  // Apply the palette first through normal inheritance, local to this load.
  const overlay = themes.get(id);
  const parents = [basePalette, ...overlay.extends];
  return resolveTheme(
    new Map(themes).set(id, {
      ...overlay,
      extends: parents,
      set: { ...overlay.set, extends: parents },
    }),
    id
  );
}

/** SwiftUI view/modifier rows in the shared mapping format. */
export async function getSwiftuiMapping() {
  const { readMapping } = await import('./mapping.js');
  return readMapping(await readThemeFile('hig/swiftui-mapping.lino'));
}
