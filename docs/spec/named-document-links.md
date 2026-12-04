# Named document links

`writeDocumentLinks(document, links, { namespace })` writes a projected UI
document into a doublet storage that supports named addresses. The result
contains two root addresses and maps of named elements and atoms for lookup.
`readDocumentLinks(links, { roots })` reconstructs the projected document.
The roots can also be passed to `bindStoreLinks` on a synced client.

The caller supplies a namespace for each document in a storage. Addresses
are canonical `@ui:` keys containing the namespace, role and role-specific
identity. A named element is identified by its exact document ID within that
namespace. A move preserves its address, and renaming it changes the address.
Anonymous elements use their ordered path in the document.

- An element is `(id kind)`. Its source is its own address. Its target is
  the kind atom, or `0` for an element without a kind. Atom links have
  their own address at both ends.
- A property is a link from the element to its property value. The property
  value links the property name atom to the sequence of values. Anonymous
  groups and named compound values have distinct encodings.
- A sequence stores one link per item with the previous sequence address
  as its source and the item as its target. The empty sequence is `0`.
  This preserves order and repeated values in roots, children and properties.
- Named fields on the element locate its property and child sequences,
  positional values and opaque values. The document roots locate the
  ordered top-level elements and the opaque document values.

Published roots and fields address the current document. Older named rows
may remain in the storage after editing or removal. Reading follows links
from the two current roots.

The `document.links` acyclicity rule in the
[LiNo ontology](../../packages/ui-core/src/ontology.lino) applies to
document containment and value sequences. The graph can still contain
self-typed links, cyclic types and ordinary document references such as an
action that targets its own element. The legacy numeric document encoding
and its root handles are also accepted by the adapters.

## Ontology viewer

For ontology graphs, use `linoToNetwork(text, { identity: 'structural' })`,
`<lino-network identity="structural">`, or `--identity structural` on the CLI.
Named links retain their IDs and can also be vertices. Equal anonymous links
share a vertex using ui-core's structural equality, including when both are
referenced by other links. Cyclic references, self-links and free ends are
represented directly. Select **Ontology bootstrap** in the sample picker to
see those links in the [network example](../../packages/ui-components/examples/lino-network.html).
