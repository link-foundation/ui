import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allLinks,
  connectInProcess,
  createLinksServer,
  createNames,
  createSyncedLinks,
  fromDoubletsWeb,
  createMemoryLinks,
  createSqlLinks,
  getLink,
  isAddress,
  linksFromLino,
  linksToLino,
  linoTextAdapter,
  openSyncedLinks,
  pairAddress,
  runQuery,
  typeMarkers,
  typeSystem,
} from '../src/index.js';

const sqlite = await import('node:sqlite').catch(() => null);
const doublets = await import('doublets-web').catch(() => null);

const graph = `Type: Type Type
Extends: Type Extends
first: second first
second: first second
`;

for (const backend of ['memory', 'sqlite']) {
  test(
    `${backend} stores names and structural addresses as link identity`,
    { skip: backend === 'sqlite' && !sqlite },
    () => {
      const db =
        backend === 'sqlite' ? new sqlite.DatabaseSync(':memory:') : null;
      try {
        const open = () => (db ? createSqlLinks(db) : createMemoryLinks());
        const links = open();
        const numeric = links.create();
        assert.equal(typeof numeric, 'number');
        assert.equal(isAddress('first'), true);
        assert.equal(isAddress('0'), false);
        assert.equal(isAddress('@pair:invalid'), false);
        assert.deepEqual(linksFromLino(links, graph), [
          'Type',
          'Extends',
          'first',
          'second',
        ]);
        const id = pairAddress('first', 'second');
        assert.notEqual(id, pairAddress('second', 'first'));
        assert.notEqual(id, pairAddress(1, '1 name'));
        links.createAt(id);
        links.update(id, 'first', 'second');
        assert.throws(() => links.update(id, 'second', 'first'), {
          code: 'bad-reference',
        });
        assert.equal(
          allLinks(links, { from_id: 'first', to_id: 'second' }).length,
          2
        );
        assert.equal(getLink(db ? open() : links, id)?.to_id, 'second');
        links.delete(numeric);
        const copy = createMemoryLinks();
        linksFromLino(copy, linksToLino(links));
        assert.deepEqual(allLinks(copy), allLinks(links));
      } finally {
        db?.close();
      }
    }
  );
}

test('native names work in substitution and the Type bootstrap', () => {
  const links = createMemoryLinks();
  const markers = typeMarkers(links);
  assert.deepEqual(markers, { root: 'Type', extends: 'Extends' });
  assert.equal(getLink(links, 'Extends').from_id, 'Type');
  assert.equal(getLink(links, 'number').from_id, 'ValueKind');
  assert.equal(getLink(links, 'Pair').to_id, 'Pair');
  assert.equal(getLink(links, 'Nothing').to_id, 'Nothing');
  runQuery({ links, autoCreate: true }, '() ((Widget: Type Widget))');
  assert.equal(typeSystem(links, markers).isOf('Widget', 'Type'), true);
  assert.deepEqual(typeMarkers(links), markers);
});

test('legacy aliases can use the spelling reserved for structural addresses', () => {
  const links = createMemoryLinks();
  const names = createNames();
  const [id] = linksFromLino(links, "'@pair:legacy': 0 0", { names });
  assert.equal(typeof id, 'number');
  assert.equal(names.getByName('@pair:legacy'), id);
});

test(
  'doublets-web keeps named addresses across private slot allocation',
  { skip: !doublets },
  () => {
    const united = new doublets.UnitedLinks(new doublets.LinksConstants());
    const numeric = fromDoubletsWeb(doublets, united);
    const original = numeric.create();
    numeric.update(original, original, original);
    const open = () =>
      fromDoubletsWeb(doublets, united, { namedAddresses: true });
    const links = open();
    links.createAt('label');
    links.update('label', original, 'future');
    const pair = pairAddress('label', 'future');
    links.createAt(pair);
    assert.equal(getLink(links, 'future'), null);
    links.createAt('future');
    links.delete('future');
    assert.equal(links.count({ to_id: 'future' }), 2);
    links.createAt('future');
    assert.equal(getLink(open(), pair).from_id, 'label');
    assert.deepEqual(
      allLinks(links).map(({ id }) => id),
      [original, pair, 'future', 'label']
    );
  }
);

test('named addresses survive an offline restart and synchronize unchanged', async () => {
  const links = createMemoryLinks();
  const server = createLinksServer({ links, namedAddresses: true });
  let document = '';
  const adapter = linoTextAdapter({
    read: () => document,
    write: (text) => {
      document = text;
    },
  });
  const offline = await openSyncedLinks({ adapter, namedAddresses: true });
  const transport = connectInProcess(server);
  const reader = createSyncedLinks({ transport, namedAddresses: true });
  try {
    await reader.subscribe(['*', 'note']);
    offline.createAt('note');
    offline.update('note', 'note', 'note');
    const id = pairAddress('note', 'note');
    offline.createAt(id);
    await offline.flush();
    const restored = await openSyncedLinks({
      adapter,
      namedAddresses: true,
      transport: connectInProcess(server),
    });
    await restored.flush();
    assert.deepEqual(allLinks(links), allLinks(restored));
    assert.equal(getLink(reader, id)?.from_id, 'note');
    const removed = await reader.query('((note: note note)) ()');
    assert.ok(removed.some(({ before }) => before.id === 'note'));
    assert.equal(getLink(links, id), null);
  } finally {
    transport.close();
  }
});
