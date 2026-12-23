import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readSchema } from '@link-foundation/ui-settings';
import {
  createWorkspaceTabs,
  createSettingsShortcuts,
} from '@link-foundation/ui-components/layout';

test('host selection restores one tab stop without stealing focus or notifying again', () => {
  const { document } = new JSDOM(
    '<input><section id="existing"></section><section></section>'
  ).window;
  const panels = [...document.querySelectorAll('section')];
  const requests = [];
  const tabs = createWorkspaceTabs({
    document,
    label: 'Werkzeuge',
    selected: 'a',
    tabs: [
      {
        id: 'a',
        label: 'Eins',
        panel: panels[0],
        icon: document.createElement('i'),
      },
      { id: 'b', label: 'Zwei', panel: panels[1] },
    ],
    onChange: (id) => requests.push(id),
  });
  document.body.append(tabs.element);
  const [a, b] = tabs.element.children;
  assert.equal(a.getAttribute('aria-controls'), 'existing');
  assert.equal(a.firstChild.getAttribute('aria-hidden'), 'true');
  b.click();
  assert.deepEqual(requests, ['b']);
  assert.equal(panels[1].hidden, true);
  const input = document.querySelector('input');
  input.focus();
  tabs.select('b');
  assert.equal(document.activeElement, input);
  assert.deepEqual([a.tabIndex, b.tabIndex], [-1, 0]);
  assert.equal(panels[1].getAttribute('aria-labelledby'), b.id);
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, false);
  tabs.destroy();
  a.click();
  assert.deepEqual(requests, ['b']);
});

test('schema shortcuts share current values, translated choices and teardown with the target', () => {
  const { document } = new JSDOM('').window;
  const { schema } = readSchema(`prefs: schema
  version 1
skin:
  type choice
  label Design
  options light dark
  default light
  option-labels
    light Hell
    dark Dunkel
other:
  type text
  default unchanged`);
  let values = { other: 'saved' };
  let listener;
  const target = {
    values: () => values,
    update(next) {
      values = { ...values, ...next };
    },
    subscribe(fn) {
      listener = fn;
      return () => {
        listener = null;
      };
    },
  };
  const group = createSettingsShortcuts(schema, {
    document,
    target,
    keys: ['skin'],
    label: 'Einstellungen',
  });
  const select = group.element.querySelector('select');
  assert.equal(select.labels[0].firstChild.textContent, 'Design');
  assert.equal(select.options[1].textContent, 'Dunkel');
  select.value = 'dark';
  const change = () =>
    select.dispatchEvent(
      new document.defaultView.Event('change', { bubbles: true })
    );
  change();
  assert.deepEqual({ ...values }, { skin: 'dark', other: 'saved' });
  values = { ...values, skin: 'light' };
  listener(values);
  assert.equal(select.value, 'light');
  group.destroy();
  assert.equal(listener, null);
  select.value = 'dark';
  change();
  assert.equal(values.skin, 'light');
});
