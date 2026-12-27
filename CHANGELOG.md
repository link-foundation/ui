# Changelog

## 1.0.0

### Major Changes

- Validate numeric SVG attributes in caller-supplied frames. Keep the warning icon compatible with Lucide's renamed module. Ship the chart guide separately and update native rendering and offline installation tests for current CI runtimes.

  Use one label and translated values for settings choices, omit empty preset controls, and let drawer actions wrap in the host color scheme.

  Expose palette and overlay metadata in listThemes and let loadTheme compose an overlay with a shipped base palette.

  Install the framework as `@link-foundation/ui`. Change imports from
  `@link-foundation/ui-<feature>` to `@link-foundation/ui/<feature>`, keeping
  any further subpath. The root exposes the core API. All features now share
  one version and one dependency tree.

  Add responsive controlled workspace tabs and localized settings shortcuts to the layout entry point.

  Keep settings sliders and choices usable in narrow drawers, size choice menus to their content within the viewport, and add the `compactActions` option for localized close and reset icons.

  Check the npm package size before publication, reserve publishing credentials for releases on main and reject missing CI results.

All notable changes to `@link-foundation/ui` are recorded here by
[Changesets](https://github.com/changesets/changesets).

The release history of the template this repository was created from is kept in
[docs/template-history/CHANGELOG.md](docs/template-history/CHANGELOG.md).
