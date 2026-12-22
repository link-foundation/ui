import { it } from 'node:test';
import assert from 'node:assert/strict';
import { listThemes, loadTheme } from '../src/index.js';

it('loads every shipped theme as data with a dark mode', async () => {
  assert.deepEqual(listThemes().slice(0, 6), [
    'base',
    'material3',
    'fluent2',
    'hig',
    'hig-ios',
    'hig-macos',
  ]);
  for (const id of listThemes()) {
    const theme = await loadTheme(id);
    assert.equal(theme.id, id);
    assert.ok(theme.modes.dark.size > 0);
    assert.deepEqual(theme.diagnostics, []);
  }
  await assert.rejects(loadTheme('../other'), RangeError);
});

it('classifies the catalog by normal palette availability in both schemes', async () => {
  const entries = listThemes({ metadata: true });
  assert.deepEqual(
    entries.map(({ id }) => id),
    listThemes()
  );
  for (const { id, kind } of entries) {
    const theme = await loadTheme(id);
    for (const tokens of [theme.tokens, theme.modes.dark]) {
      assert.equal(
        kind,
        tokens.has('color.primary') ? 'palette' : 'overlay',
        id
      );
    }
  }
});

it('composes only overlays and leaves shared sources intact', async () => {
  const options = { basePalette: 'material3' };
  const id = 'chat-cards';
  const composed = await loadTheme(id, options);
  assert.equal(composed.id, id);
  assert.deepEqual(composed.diagnostics, []);
  assert.deepEqual(
    composed.tokens.get('color.primary'),
    (await loadTheme('material3')).tokens.get('color.primary')
  );
  assert.ok(composed.tokens.has('chat.style.radius'));
  assert.ok(!(await loadTheme(id)).tokens.has('color.primary'));
  await assert.rejects(
    loadTheme(id, { basePalette: 'composer-flat' }),
    RangeError
  );
  await assert.rejects(loadTheme(id, { basePalette: 'unknown' }), RangeError);
  await assert.rejects(loadTheme('base', options), RangeError);
});
