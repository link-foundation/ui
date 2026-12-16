/** The document's projected tree as named links and ordered sequence doublets. */
import { documentConstraint, SPEC_VERSION } from '@link-foundation/ui-core';
import { check } from '../errors.js';
import { linkAt } from './live-graph.js';

const prefix = '@ui:';
const address = (namespace, kind, key) =>
  prefix + JSON.stringify([namespace, kind, key]);
const constraint = documentConstraint('document.links');

function addressFields(id) {
  if (typeof id !== 'string' || !id.startsWith(prefix)) {
    return [];
  }
  try {
    const fields = JSON.parse(id.slice(prefix.length));
    return Array.isArray(fields) ? fields : [];
  } catch {
    return [];
  }
}

export const isNamedDocument = (roots) =>
  addressFields(roots?.[0])[1] === 'root';
export const documentNamespace = (roots) => addressFields(roots[0])[0];

function guardAncestry() {
  const active = new Set();
  return (identity, describe, visit) => {
    if (constraint && active.has(identity)) {
      check(false, constraint.code, `Cycle at ${describe()}`);
    }
    active.add(identity);
    const result = visit(identity);
    active.delete(identity);
    return result;
  };
}

function documentGraph(namespace) {
  const links = new Map();
  const atoms = new Map();
  const elements = new Map();
  const visit = guardAncestry();
  const put = (role, key, from_id, to_id) => {
    const id = address(namespace, role, key);
    links.set(id, { id, from_id: from_id ?? id, to_id: to_id ?? id });
    return id;
  };
  const atom = (value) => {
    if (!atoms.has(value)) {
      atoms.set(value, put('atom', value));
    }
    return atoms.get(value);
  };
  const sequence = (key, items) =>
    items.reduce(
      (tail, item, i) => put('sequence', [...key, i], tail, item),
      0
    );
  const values = (key, items = []) =>
    visit(
      items,
      () => `value ${key.join('.')}`,
      () =>
        sequence(
          key,
          items.map((item, index) => {
            if (typeof item === 'string') {
              return atom(item);
            }
            const group = Array.isArray(item);
            const path = [...key, index];
            return put(
              'value',
              path,
              group ? 0 : atom(item.id),
              values(path, group ? item : item.values)
            );
          })
        )
    );
  const element = (node, path) =>
    visit(
      node,
      () => `element ${node.id ?? path.join('.')}`,
      () => {
        const key = node.id ?? path;
        const owner = put(
          'element',
          key,
          undefined,
          node.kind === null || node.kind === undefined ? 0 : atom(node.kind)
        );
        if (node.id !== null && node.id !== undefined) {
          check(
            !elements.has(node.id),
            'bad-doublets',
            `Duplicate element ${node.id}`
          );
          elements.set(node.id, owner);
        }
        const field = (name, value) => put('field', [key, name], owner, value);
        field('positional', values([key, 'positional'], node.positional));
        field('unknown', values([key, 'unknown'], node.unknown));
        field(
          'properties',
          sequence(
            [key, 'properties'],
            (node.properties ?? []).map(({ name, values: items }, index) => {
              const property = [key, 'properties', index];
              const value = put(
                'property-value',
                property,
                atom(name),
                values(property, items)
              );
              return put('property', property, owner, value);
            })
          )
        );
        field(
          'children',
          sequence(
            [key, 'children'],
            (node.children ?? []).map((child, i) =>
              element(child, [...path, i])
            )
          )
        );
        return owner;
      }
    );
  return { links, atoms, elements, put, values, element, sequence };
}

/** Write complete rows before publishing the two stable document roots. */
export function writeNamedDocument(document, storage, namespace) {
  check(
    typeof namespace === 'string' && namespace.length > 0,
    'bad-doublets',
    'A named document needs a namespace'
  );
  check(
    storage.namedAddresses && typeof storage.createAt === 'function',
    'bad-doublets',
    'The storage does not accept named links'
  );
  const graph = documentGraph(namespace);
  const top = graph.sequence(
    ['root'],
    document.roots.map((root, index) => graph.element(root, [index]))
  );
  const unknown = graph.values(['unknown'], document.unknown);
  const roots = [
    graph.put('root', 'elements', 0, top),
    graph.put('root', 'unknown', 0, unknown),
  ];
  for (const { id, from_id, to_id } of graph.links.values()) {
    const row = linkAt(storage, id);
    if (!row) {
      storage.createAt(id);
    }
    if (row?.from_id !== from_id || row?.to_id !== to_id) {
      storage.update(id, from_id, to_id);
    }
  }
  return { roots, elements: graph.elements, atoms: graph.atoms };
}

function documentReader(links, namespace) {
  const reachable = new Set();
  const handles = [];
  const get = (id, kind) => {
    const [scope, role, key] = addressFields(id);
    const row = linkAt(links, id);
    check(
      row && scope === namespace && role === kind,
      'bad-doublets',
      `Expected a ${kind} link at ${id}`
    );
    reachable.add(id);
    return { ...row, key };
  };
  const visit = guardAncestry();
  const read = (id, fn) => visit(id, () => `link ${id}`, fn);
  const sequence = (tail) => {
    const items = [];
    const seen = new Set();
    while (tail !== 0) {
      check(
        !constraint || !seen.has(tail),
        constraint?.code,
        `Cycle at sequence ${tail}`
      );
      seen.add(tail);
      const entry = get(tail, 'sequence');
      items.push(entry.to_id);
      tail = entry.from_id;
    }
    return items.reverse();
  };
  const atom = (id) => {
    const { key, from_id, to_id } = get(id, 'atom');
    check(
      typeof key === 'string' && from_id === id && to_id === id,
      'bad-doublets',
      `Invalid atom ${id}`
    );
    return key;
  };
  const values = (id) =>
    sequence(id).map((part) => {
      if (addressFields(part)[1] === 'atom') {
        return atom(part);
      }
      return read(part, () => {
        const value = get(part, 'value');
        const items = values(value.to_id);
        return value.from_id === 0
          ? items
          : { id: atom(value.from_id), values: items };
      });
    });
  const byId = new Map();
  const element = (owner) =>
    read(owner, () => {
      const row = get(owner, 'element');
      check(row.from_id === owner, 'bad-doublets', `Invalid element ${owner}`);
      handles.push(owner);
      const field = (name) => {
        const relation = get(
          address(namespace, 'field', [row.key, name]),
          'field'
        );
        check(
          relation.from_id === owner,
          'bad-doublets',
          `Invalid ${name} of ${owner}`
        );
        return relation.to_id;
      };
      const id = typeof row.key === 'string' ? row.key : null;
      const node = {
        id,
        kind: row.to_id === 0 ? null : atom(row.to_id),
        positional: values(field('positional')),
        properties: sequence(field('properties')).map((part) => {
          const property = get(part, 'property');
          check(
            property.from_id === owner,
            'bad-doublets',
            `Invalid property ${part}`
          );
          const value = get(property.to_id, 'property-value');
          return { name: atom(value.from_id), values: values(value.to_id) };
        }),
        children: [],
        unknown: values(field('unknown')),
      };
      if (id !== null) {
        check(!byId.has(id), 'bad-doublets', `Duplicate element ${id}`);
        byId.set(id, node);
      }
      node.children = sequence(field('children')).map(element);
      return node;
    });
  return { get, sequence, values, element, byId, handles, reachable };
}

export function readNamedGraph(links, roots) {
  const namespace = documentNamespace(roots);
  check(
    roots.length === 2,
    'bad-doublets',
    'roots must be [elements, unknown]'
  );
  const reader = documentReader(links, namespace);
  const [top, unknown] = roots.map((id, i) => {
    const root = reader.get(id, 'root');
    check(
      root.from_id === 0 && root.key === ['elements', 'unknown'][i],
      'bad-doublets',
      `Invalid document root ${id}`
    );
    return root.to_id;
  });
  return {
    document: {
      spec: SPEC_VERSION,
      roots: reader.sequence(top).map(reader.element),
      unknown: reader.values(unknown),
      byId: reader.byId,
      diagnostics: [],
    },
    handles: reader.handles,
    reachable: reader.reachable,
  };
}
