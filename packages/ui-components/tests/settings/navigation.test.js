import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSchema } from '@link-foundation/ui-settings';
import * as settings from '../../src/settings/index.js';

const { schema } = readSchema(`sky: section
  label Sky
  tabs stars1 stars3
  levels page panel
stars3.count:
  type range
  min 0
  max 10
  label Count
  default 3
  section sky
  level page panel
  tab stars3
other:
  type number
  default 1
  section sky
  tab stars1
hidden:
  type number
  default 1
  section sky
  visible-when other 2
secret: section
  visible-when other 2
private:
  type number
  default 1
  section secret`);

test('localized jump targets respect each level and leave the model unfiltered', () => {
  const labels = {
    Sky: 'Cielo',
    panel: 'Panel',
    stars3: 'Estrellas',
    Count: 'Cantidad',
  };
  const find = (query) =>
    settings.findPanelTargets(
      schema,
      {},
      {
        query,
        translate: (value) => labels[value] ?? value,
        available: ({ field, level, values }) =>
          field.key !== 'stars3.count' ||
          (level === 'panel' && values.other === 1),
      }
    );
  const [target] = find(' STARS3.count ');
  assert.deepEqual(find('cantidad'), [target]);
  assert.equal(target.label, 'Cielo · Panel · Estrellas · Cantidad');
  assert.deepEqual(
    [target.section, target.level, target.tab, target.key],
    ['sky', 'panel', 'stars3', 'stars3.count']
  );
  assert.equal(find('Cielo').length, 3);
  assert.deepEqual(find('hidden'), []);
  assert.deepEqual(find('private'), []);
  assert.deepEqual(find(' '), []);
  assert.equal(
    settings.findPanelTargets(schema, {}, { query: 'Count' }).length,
    2
  );
  assert.equal(
    settings.buildPanelModel(
      schema,
      {},
      { tabs: { sky: target.tab }, level: target.level }
    ).sections[0].fields[0].key,
    target.key
  );
  assert.equal(
    settings.buildPanelModel(schema, {}).sections[0].fields[0].key,
    'other'
  );
});

test('headless tab movement wraps visible entries and ignores unrelated keys', () => {
  const move = (key, index = 0) => settings.nextTabIndex(key, index, 3);
  for (const key of ['ArrowLeft', 'ArrowUp']) {
    assert.equal(move(key), 2);
  }
  for (const key of ['ArrowRight', 'ArrowDown']) {
    assert.equal(move(key, 2), 0);
  }
  assert.equal(move('Home', 1), 0);
  assert.equal(move('End'), 2);
  assert.equal(move('Tab'), undefined);
  assert.equal(settings.nextTabIndex('End', 0, 0), undefined);
});

test('a host can reveal a destination and focus its slider alongside presets and samples', () => {
  const dom = new JSDOM(
    '<main><button>Preset</button><output>Sample</output></main>'
  );
  const { document } = dom.window;
  const host = document.querySelector('main');
  const [target] = settings.findPanelTargets(
    schema,
    {},
    { query: 'stars3.count', available: ({ level }) => level === 'panel' }
  );
  const model = settings.buildPanelModel(
    schema,
    {},
    {
      tabs: { [target.section]: target.tab },
      sectionLevels: { [target.section]: target.level },
    }
  );
  const row = settings.mountSettingsRow(
    host,
    schema,
    model.sections[0].fields[0]
  );
  const slider = host.querySelector('[role=slider]');
  slider.focus();
  assert.equal(document.activeElement, slider);
  assert.match(host.textContent, /PresetSampleCount/);
  row.destroy();
  dom.window.close();
});
