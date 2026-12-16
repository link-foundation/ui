import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from '@link-foundation/ui-core';
import {
  connectInProcess,
  createLinksServer,
  createMemoryLinks,
  createSyncedLinks,
  getLink,
} from '@link-foundation/ui-links';
import {
  bindStoreLinks,
  createStore,
  readDocumentLinks,
  writeDocumentLinks,
} from '../src/index.js';

test('named document doublets preserve order and connect elements to kind, property and child links', () => {
  const links = createMemoryLinks();
  const document = parse(`screen: stack
  direction vertical
  second: text Second
  first: button
    label First
    on press
      navigate screen
spare: text Spare
`);
  const root = writeDocumentLinks(document, links, { namespace: 'main' });
  assert.equal(typeof root.roots[0], 'string');
  const screen = root.elements.get('screen');
  const element = getLink(links, screen);
  assert.equal(element.from_id, screen);
  assert.equal(element.to_id, root.atoms.get('stack'));
  assert.ok(links.count({ from_id: screen }) > 1);
  assert.deepEqual(readDocumentLinks(links, root).roots, document.roots);
  const updated = parse(
    'screen: stack\n  first: button\n  second: text Second'
  );
  assert.equal(
    writeDocumentLinks(updated, links, { namespace: 'main' }).elements.get(
      'screen'
    ),
    screen
  );
  assert.deepEqual(readDocumentLinks(links, root).roots, updated.roots);
  assert.deepEqual(
    readDocumentLinks(
      links,
      writeDocumentLinks(document, links, { namespace: 'copy' })
    ).roots,
    document.roots
  );
});

test('named document links reject cycles using the document constraint', () => {
  const links = createMemoryLinks();
  const where = writeDocumentLinks(parse('a: stack\n  b: text B'), links, {
    namespace: 'cycle',
  });
  const a = where.elements.get('a');
  const aChildren = linksForOwner(links, a).find((link) =>
    link.id.includes('"children"')
  );
  const sequence = getLink(links, aChildren.to_id);
  links.update(sequence.id, sequence.from_id, a);
  assert.throws(() => readDocumentLinks(links, where), {
    code: 'bad-doublets',
    message: `Cycle at link ${a}`,
  });
});

test('named document writes reject cyclic children without publishing rows', () => {
  const links = createMemoryLinks();
  const document = parse('screen: stack');
  document.roots[0].children.push(document.roots[0]);
  assert.throws(
    () => writeDocumentLinks(document, links, { namespace: 'cycle' }),
    { code: 'bad-doublets', message: 'Cycle at element screen' }
  );
  assert.equal(links.count(), 0);
});

test('live named documents synchronize edits between stores', async () => {
  const links = createMemoryLinks();
  const where = writeDocumentLinks(
    parse('a: stack\n  b: text B\n  c: text C'),
    links,
    { namespace: 'shared' }
  );
  const server = createLinksServer({ links, namedAddresses: true });
  const capture = async () => {
    const transport = connectInProcess(server);
    const remote = createSyncedLinks({ transport, namedAddresses: true });
    await remote.subscribe();
    const store = createStore();
    return { store, transport, binding: bindStoreLinks(store, remote, where) };
  };
  const first = await capture();
  const second = await capture();
  try {
    first.store.rename('b', 'new-name');
    first.store.setPositional('new-name', ['Updated']);
    await first.binding.flush();
    await second.binding.flush();
    assert.deepEqual(
      second.store.toDocument().roots,
      first.store.toDocument().roots
    );
    second.store.move('c', 'a', 0);
    await second.binding.flush();
    await first.binding.flush();
    assert.deepEqual(first.store.children('a'), ['c', 'new-name']);
  } finally {
    for (const { binding, transport } of [first, second]) {
      binding();
      transport.close();
    }
  }
});

function linksForOwner(links, from_id) {
  const rows = [];
  links.each((link) => rows.push(link), { from_id });
  return rows;
}
