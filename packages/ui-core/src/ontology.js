/** Runtime readers for the duplet and encoding definitions in ontology.lino. */
import { parseNested } from './links.js';
import { ONTOLOGY_BOOTSTRAP_TEXT } from './ontology-bootstrap-text.js';
import { ONTOLOGY_TEXT } from './ontology-text.js';

const definitions = new Map(
  parseNested(`${ONTOLOGY_BOOTSTRAP_TEXT}\n${ONTOLOGY_TEXT}`).map(
    ({ id, values }) => [id, Object.freeze(values.map((value) => value.id))]
  )
);

export const ontologyDefinition = (id) => definitions.get(id);

export const valueKindNames = Object.freeze(
  [...definitions]
    .filter(
      ([id, [source, target]]) =>
        id !== source &&
        id === target &&
        source === definitions.get('value.kind')[1]
    )
    .map(([id]) => id)
);

export const encodingKinds = (encoding) =>
  valueKindNames.filter((kind) => definitions.has(`${encoding}.${kind}`));

/** Apply a declared encoding pattern to the references of a new or stored link. */
export function encodingParts(name, references) {
  return ontologyDefinition(name)
    .slice(1)
    .map((part) => (part === 'empty' ? 0 : references[part]));
}

/** Read the validation policy for a projected document relation. */
export function documentConstraint(relation) {
  const [kind, code, severity] = ontologyDefinition(relation) ?? [];
  return kind === 'acyclic' ? { code, severity } : null;
}

/** Does a proposed edge close a cycle in this relation? Traverse iteratively. */
export function closesDocumentCycle(rule, start, targets, edges) {
  if (!rule) {
    return false;
  }
  const pending = [...targets];
  const visited = new Set();
  while (pending.length > 0) {
    const next = pending.pop();
    if (next === start) {
      return true;
    }
    if (!visited.has(next)) {
      visited.add(next);
      for (const target of edges(next)) {
        pending.push(target);
      }
    }
  }
  return false;
}
