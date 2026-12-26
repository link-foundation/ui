# @link-foundation/ui/controls

Use the controls from ui-components without installing the editor engines or
SVG chart renderer. Import `mountControls` from the package root and include
`@link-foundation/ui/controls/controls.css`. The settings panel uses
`/settings` and `/settings.css`. Network rendering uses `/links-view` and
`/links-view/configurations`, including the force layout and bundled workers.

See the [installation guide](https://github.com/link-foundation/ui/blob/main/docs/monorepo.md#optional-integrations-and-installation-size)
for the editor model, accessible chart tables and optional integrations.

For scroll navigation and floating elements, import `attachScrollNavigation`
from `/layout` and `positionFloating` from `/overlays`. Import each embed
provider you use (`telegram`, `vk` or `x`) to register it with `/embed`.
Static brand modules each contain one mark and its asset record.

```js
import {
  createEmbed,
  getEmbedProvider,
} from '@link-foundation/ui/controls/embed';
import '@link-foundation/ui/controls/embed/providers/telegram';
import github from '@link-foundation/ui/controls/icons/brand/github';
```

Available marks are `discord`, `github`, `habr`, `stackoverflow`, `telegram`,
`vk`, `x` and `youtube`.
