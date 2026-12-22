# @link-foundation/ui-controls

## 0.2.1

### Patch Changes

- Verify independent offline component installs on Windows using local archive lockfiles.

  Verify that bundling the packed controls package keeps opt-in embed providers and drops unused brand icons.

  Export screenshotSvg and differentPixels from the screenshot subpath for SVG path conversion and exact comparisons of captured frames.

## 0.2.0

### Minor Changes

- a332bb6: Expose scroll navigation, floating positioning, embeds, opt-in providers and individual brand icons in ui-controls. Share navigation and positioning declarations with ui-components.

## 0.1.1

### Patch Changes

- 2359557: Install ui-controls and ui-devmode for controls, settings, links-view and the foreign inspector without CodeMirror, SVG chart dependencies or the Vue compiler. Add standalone ui-editor, ui-charts and ui-import-dom packages and preserve existing entry points.
