# @link-foundation/ui/import-dom

Use `importDom(root)` to convert a live DOM subtree to Links Notation and
retain a map of IDs to source nodes. Use `importHtml(text)` for HTML strings.
Both functions share the mapping rules and diagnostics of
`@link-foundation/ui/convert/browser` without installing the Vue or JSX compiler.
