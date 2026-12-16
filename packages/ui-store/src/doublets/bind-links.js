/** Bidirectional document binding. Fragment writes precede handle publication. */
import { bindingNames } from './string-names.js';
import { applySnapshot } from './reconcile.js';
import { check } from '../errors.js';
import { documentWriter, linkAt, readGraph } from './live-graph.js';
import {
  documentNamespace,
  isNamedDocument,
  readNamedGraph,
  writeNamedDocument,
} from './named-document.js';

function documentBinding(links, store, roots, names) {
  if (isNamedDocument(roots)) {
    return {
      resolve: (id) => id,
      read: () => readNamedGraph(links, roots),
      write(handles) {
        writeNamedDocument(store.toDocument(), links, documentNamespace(roots));
        const snapshot = readNamedGraph(links, roots);
        let index = 0;
        const walk = (ids) =>
          ids.forEach((id) => {
            handles.set(id, snapshot.handles[index++]);
            walk(store.children(id));
          });
        handles.clear();
        walk(store.roots());
        return snapshot.reachable;
      },
    };
  }
  const boundNames = bindingNames(links, names);
  const writer = documentWriter(links, boundNames);
  const read = () => readGraph(links, { roots, names: boundNames });
  return {
    resolve: writer.resolve,
    read,
    write(handles) {
      const element = (id) => {
        const node = store.get(id);
        return writer.element(
          { ...node, id: node.name },
          id,
          store.children(id).map(element),
          handles
        );
      };
      writer.handle(
        writer.sequence(store.roots().map(element)),
        writer.resolve(roots[0])
      );
      writer.handle(
        writer.values(store.toDocument().unknown),
        writer.resolve(roots[1])
      );
      return read().reachable;
    },
  };
}

/**
 * Follow a loaded/subscribed links graph. Links win the initial load.
 * The returned disposer has `flush()` to await writes and reconciliation.
 * Invalid intermediate graphs wait for subsequent cache changes; flush
 * reports an incomplete graph.
 */
export function bindStoreLinks(
  store,
  links,
  { roots, names = links.names, onError = () => {} }
) {
  check(
    typeof links.onChange === 'function',
    'bad-doublets',
    'bindStoreLinks needs onChange'
  );
  check(
    Array.isArray(roots) &&
      roots.length === 2 &&
      roots.every(
        (id) => linkAt(links, links.resolve?.(id) ?? id)?.from_id === 0
      ),
    'bad-doublets',
    'Live binding requires stable roots from writeDocumentLinks'
  );
  const { read, resolve, write } = documentBinding(links, store, roots, names);
  let handles = new Map();
  let stopped = false;
  let applying = false;
  let queued = null;
  let failure = null;
  let writeFailure = null;
  let reachable = new Set();
  let initial = true;

  const receive = () => {
    const snapshot = read();
    applying = true;
    try {
      const next = applySnapshot(store, snapshot, handles, initial, resolve);
      initial = false;
      handles = next;
      reachable = snapshot.reachable;
      failure = null;
    } finally {
      applying = false;
    }
  };
  receive();
  const schedule = () => {
    if (stopped || applying || queued) {
      return;
    }
    queued = Promise.resolve().then(() => {
      queued = null;
      if (!stopped) {
        try {
          receive();
        } catch (error) {
          failure = error;
          onError(error);
        }
      }
    });
  };
  const stopLinks = links.onChange(({ before, after, origin }) => {
    if (origin === 'remap') {
      reachable = new Set([...reachable].map(resolve));
      return;
    }
    if (failure || reachable.has(resolve((after ?? before).id))) {
      schedule();
    }
  });
  const stopStore = store.subscribe((events) => {
    for (const event of events) {
      if (event.type === 'rename' && handles.has(event.before)) {
        handles.set(event.after, handles.get(event.before));
        handles.delete(event.before);
      }
    }
    if (applying || stopped) {
      return;
    }
    applying = true;
    writeFailure = null;
    try {
      reachable = write(handles);
    } catch (error) {
      writeFailure = error;
      onError(error);
    } finally {
      applying = false;
    }
  });
  const dispose = () => {
    stopped = true;
    stopStore();
    stopLinks();
  };
  dispose.flush = async () => {
    await links.flush?.();
    await queued;
    if (!stopped) {
      receive();
    }
    if (writeFailure || failure) {
      throw writeFailure ?? failure;
    }
  };
  return dispose;
}
