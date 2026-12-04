---
'@link-foundation/ui-core': patch
---

Override `dompurify` to `^3.5.0` in the root lock so `mermaid` and `monaco-editor` (which pins `dompurify` 3.4.17) resolve to 3.5.1, clearing the `SAFE_FOR_TEMPLATES` advisories GHSA-qm7q-q8h9-jg8q and GHSA-hrxw-jjj6-2g2j.
