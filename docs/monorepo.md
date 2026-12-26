# One npm package, many entry points

Install the framework once. All JavaScript features share the version of
`@link-foundation/ui` and ship in the same npm archive.

```sh
npm install @link-foundation/ui
```

```js
import { parse } from '@link-foundation/ui';
import { mountControls } from '@link-foundation/ui/controls';
import '@link-foundation/ui/controls/controls.css';
import { createSettingsPanel } from '@link-foundation/ui/controls/settings';
import '@link-foundation/ui/controls/settings.css';
import { defineLinksNetwork } from '@link-foundation/ui/controls/links-view';
import { mountForeignDevMode } from '@link-foundation/ui/devmode/foreign';
```

## Migrating an application

For Node.js consumers, the unified package requires 22.11 or later to support
the localization runtime. This also applies when migrating from a module that
previously supported Node.js 20.

Remove the old individual UI dependencies from your manifest, install the
root package and refresh your lockfile. Replace the hyphen after `ui` with
a slash in imports, re-exports, type references, CSS imports, import maps
and bundler configuration. Keep the rest of the path unchanged.

| Previous import                               | New import                                          |
| --------------------------------------------- | --------------------------------------------------- |
| `@link-foundation/ui-core`                    | `@link-foundation/ui/core` or `@link-foundation/ui` |
| `@link-foundation/ui-dom/html`                | `@link-foundation/ui/dom/html`                      |
| `@link-foundation/ui-react-native/map`        | `@link-foundation/ui/react-native/map`              |
| `@link-foundation/ui-components/behavior/dom` | `@link-foundation/ui/components/behavior/dom`       |
| `@link-foundation/ui-controls/controls.css`   | `@link-foundation/ui/controls/controls.css`         |

Use the public paths listed in [the export map](../package.json). The
root exposes the core API without loading adapters. The other entry points
below are relative to `@link-foundation/ui`.

| Area                         | Entry points                                                 |
| ---------------------------- | ------------------------------------------------------------ |
| Documents, data and settings | `/core`, `/store`, `/links`, `/config`, `/settings`, `/i18n` |
| Appearance and feedback      | `/tokens`, `/themes`, `/style`, `/animation`, `/sound`       |
| Renderers                    | `/dom`, `/react`, `/react-native`, `/vue`                    |
| Components                   | `/components`, `/controls`, `/charts`, `/editor`             |
| Inspection and editing       | `/devmode`, `/designer`                                      |
| Conversion                   | `/import-dom`, `/convert`                                    |

The package includes the `ui-convert`, `link-ui-tokens` and `lino-network`
commands. The source directories retain their names so existing links to
examples and guides still work. SwiftPM and Gradle continue to manage the
native ports separately.

## Optional integrations and installation size

npm installs one production dependency tree. Choosing an entry point affects
what a bundler loads and emits, not which production dependencies npm downloads.
Use ES module imports and enable tree shaking and minification in production.
For example, import `PROGRESS_KIND` from
`@link-foundation/ui/components/controls/progress` to bundle just that renderer.
Keep explicit CSS imports and provider registration imports for their side effects.

| Need                                    | Import under `@link-foundation/ui`                           |
| --------------------------------------- | ------------------------------------------------------------ |
| Memory store without persistence        | `/store/memory`                                              |
| React hooks without React DOM           | `/react/hooks`                                               |
| Chart data and accessible tables        | `/controls/charts`                                           |
| SVG charts                              | `/charts` or `/components/charts`                            |
| Documents, diagnostics and highlighting | `/controls/editor`                                           |
| CodeMirror                              | `/editor` or `/components/editor`, plus `/editor/editor.css` |
| HTML and DOM import                     | `/import-dom`                                                |
| Browser localization                    | `/i18n/browser` or the browser condition of `/i18n`          |

Install optional peers only for integrations you use. React web needs
`react` and `react-dom` 18 or later. React Native needs React 19.1.1 or
later and `react-native` 0.82 or later. Vue needs Vue 3.4 or later in the
3.x series. See `peerDependencies` for the supported versions of ECharts,
Monaco, Mermaid, icon libraries, doublets-web and Style Dictionary.

## Adding a feature

1. Extend a folder in `packages/` or add a source folder there with
   `src/` and `tests/`. Keep the single root manifest. Do not add npm
   packages or workspaces. The site and browser extension also use root scripts.
2. Add public entry points to the root `exports` map. Include declarations
   and any browser conditions, CSS, catalogs or other assets. Include the
   required directories in `files`. Keep tests and build tooling out of the archive.
3. Declare dependencies once at the root. Keep host integrations optional
   and test imports by public name. Run `npm install` and
   `deno install --lockfile-only` after dependency changes.
4. Run `npm run check:package`. It checks tracked files and new nonignored
   files anywhere in the repository. The only other manifests allowed are
   the existing private example apps, their compatibility helper and the
   artifact transport action. They must stay private and workspace-free.
5. Run `node --test tests/single-package.test.js tests/lightweight-install.test.js`
   to exercise public imports and the packed consumer offline. The prepack
   script generates icons, network workers and license notices. Inspect the
   archive with `npm pack --dry-run` and run the [required checks](../AGENTS.md).

## Versioning and changesets

For user-facing changes, run `npm run changeset`. Name only the root in
the fragment. For example, a patch starts like this.

```markdown
---
'@link-foundation/ui': patch
---

Describe the change for the framework changelog.
```

CI checks versioning before merge. The release workflow applies the highest
pending bump to the root version and lockfile, updates `CHANGELOG.md`,
publishes one archive and uses a `v<version>` release tag. Existing feature
changelogs record releases before consolidation. See the
[external consumer guide](../experiments/published-consumer/README.md) for
the browser and registry checks.
