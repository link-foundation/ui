import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeSections } from '@link-foundation/ui-components/settings';

test('compact rows put C under B while taller rows put C under A', () => {
  const a = { rows: 1, extra: 60 };
  const b = { rows: 2 };
  const c = { rows: 1 };
  const sections = Object.freeze([a, b, c]);
  const plan = (header, row) =>
    placeSections(
      sections,
      2,
      ({ rows, extra = 0 }) => header + rows * row + extra
    );
  assert.deepEqual(plan(64, 88), [[a, c], [b]]);
  assert.deepEqual(plan(70, 46), [[a], [b, c]]);
});

test('filtering hidden sections replans the remaining sections with stable ties', () => {
  const sections = ['a', 'b', 'c', 'd'];
  const plan = (hidden) =>
    placeSections(
      sections.filter((id) => !hidden.has(id)),
      2,
      () => 1
    );
  assert.deepEqual(plan(new Set(['b'])), [['a', 'd'], ['c']]);
  assert.deepEqual(plan(new Set()), [
    ['a', 'c'],
    ['b', 'd'],
  ]);
});

test('hosts can measure the first tab with custom predicates and wrapped hints', () => {
  const a = {
    tabs: ['basic', 'advanced'],
    fields: [
      { tab: 'basic', lines: 2, when: (defaults) => defaults.show },
      { tab: 'advanced', lines: 3, when: () => true },
    ],
  };
  const b = { height: 150 };
  const c = { height: 100 };
  const plan = (show) =>
    placeSections([a, b, c], 2, (section) => {
      if (section.height) {
        return section.height;
      }
      return section.fields
        .filter(
          (field) => field.tab === section.tabs[0] && field.when({ show })
        )
        .reduce((height, field) => height + 46 + field.lines * 22, 70);
    });
  assert.equal(plan(false)[0][1], c);
  assert.equal(plan(true)[1][1], c);
});
