---
'@link-foundation/ui-core': patch
---

Refresh the npm lock files for new advisories: the root lock moves `cross-spawn` to 7.1.2 (through an override of the exact 7.0.6 pin in `command-stream` 2.4.0) and `ws` to 8.23.1, the deepcase example pins `ws` 7.5.14, the react-native example and the artifact-transport action get refreshed locks, and the universal-app example overrides `tar` to `^8.1.0`.
