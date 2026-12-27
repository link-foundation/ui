# Settings in host-owned layouts

`buildPanelModel` exposes the sections and visible fields for a selection.
Use `estimateSection` and `planSectionColumns` with initial values, tabs and
levels to lay out the columns before mounting. With estimated columns the
panel keeps each section in its initial column when a field changes.

Use `mountSettingsRow(container, schema, field, options)` to mount an
individual validated row. The row and panel accept `slots` for label, value,
reset and hint markup, `mountControl` for an asset picker or another editor,
and `layout` to move the row's labeled parts inside host markup. Return the
primary focusable element from a custom control and call the supplied change
handler when its value changes. `mountField` lets custom renderers fall back
to the standard editor. For panel section and tab chrome use
`renderSection` and `renderTab`. The panel retains the native details and
keyboard-operable tab buttons around the rendered content.

The [rich settings example](../../examples/rich-settings.html) mounts an
artwork picker and a keyboard-operable play button in a preview.

## Compact actions

Pass `compactActions: true` to `createSettingsPanel` to show 44px icon buttons
for drawer close, section reset and field reset. The default keeps the button
text visible. The `close` and `reset` messages supply each icon's title and
accessible name, including after `setMessages`. A custom `slots.reset` still
controls the contents of the field reset button.

## Host measurements

Use `placeSections` when the host owns visibility and sizing. Pass the visible
sections in display order and return a finite, nonnegative height for each.
For example, a compact layout can count rows in the first tab and include
wrapped hints and previews.

```js
import { placeSections } from '@link-foundation/ui/components/settings';

const columns = placeSections(visibleSections, 2, (section) => {
  const rows = visibleRows(section, section.tabs?.[0], defaults);
  return 70 + rows.length * 46 + hintHeight(rows) + (section.extraHeight ?? 0);
});
```

The planner measures each section once and appends the original object to
the shortest column. The first column wins ties. The column count uses the
panel's 1–12 range. Recompute when the visible sections change. Keep the
plan while editing to avoid moving controls between columns.

## Jump to a control

Import `findPanelTargets` and `nextTabIndex` from
`@link-foundation/ui/components/settings`. Keep the search text separate from
the panel filter so presets, other rows and live samples stay mounted.

```js
const targets = findPanelTargets(schema, values, {
  query,
  translate: (text, kind, target) => translateLabel(text, kind, target.section),
  available: ({ field, values, level }) => enabled(field.key, values, level),
});
async function jump({ section, level, tab, key }) {
  if (level) await selectLevel(section, level);
  if (tab) await selectTab(section, tab);
  const control = await mountedControl(key);
  control.focus({ preventScroll: true });
  control.closest('[data-key]').scrollIntoView({ block: 'center' });
}
```

The host supplies the selection and mount callbacks. A blank query returns
nothing. Each match includes the field, its key, section ID, applicable level
and tab IDs, translated `labels` and a joined `label`. Shared fields can match
at several levels. Use the optional `available` callback for host conditions
after schema visibility checks. A field can declare several levels with
`level page panel`. For keyboard activation call
`nextTabIndex(event.key, currentIndex, visibleTabs.length)`. When the result
is defined, prevent the default action, select and focus that visible tab.
