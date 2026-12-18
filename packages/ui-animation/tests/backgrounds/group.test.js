import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountGroup } from '@link-foundation/ui-animation/backgrounds/starfield';
import { environment } from './helpers.js';

function layer(image) {
  return {
    blend: 'add',
    layout: () => [{ x: 0.5, y: 0.5 }],
    createSprites: () => [{ image, size: 1 }],
  };
}

test('one clear and resize for ordered layers with independent sprite caches', () => {
  const e = environment();
  const events = [];
  e.context.clearRect = () => events.push('clear');
  e.context.drawImage = (image) =>
    events.push([image, e.context.globalCompositeOperation]);
  let writes = 0;
  let builds = 0;
  let width;
  Object.defineProperty(e.canvas, 'width', {
    get: () => width,
    set(value) {
      width = value;
      writes++;
    },
  });
  const first = layer('one');
  const group = mountGroup(
    e.canvas,
    [
      {
        ...first,
        createSprites() {
          builds++;
          return first.createSprites();
        },
      },
      layer('two'),
    ],
    { animate: false }
  );
  const check = (image, blend) => {
    assert.deepEqual(events.splice(0), [
      'clear',
      ['one', 'lighter'],
      [image, blend],
    ]);
  };
  check('two', 'lighter');
  group.updateLayer(1, { ...layer('new'), blend: 'screen' });
  check('new', 'screen');
  assert.equal(writes, 1);
  e.resize(420, 200);
  e.resize(420, 200);
  check('new', 'screen');
  assert.equal(width, 840);
  assert.equal(writes, 2);
  assert.equal(builds, 1);
  group.update({ dprCap: 1 });
  check('new', 'screen');
  assert.equal(builds, 2);
  assert.equal(e.frames.size, 0);
  group.dispose();
  group.updateLayer(0, { count: 1 });
  assert.deepEqual(events, []);
});

test('one clock drives orbit, drift, warp and host transforms through pause and resume', () => {
  const e = environment({ width: 200, height: 100 });
  const times = [];
  const group = mountGroup(
    e.canvas,
    ['orbit', 'drift', 'warp'].map((motion, i) => ({
      ...layer(motion),
      motion,
      speed: 100,
      direction: 0,
      spin: i * 90,
      layout: () => [{ x: 0.75, y: 0.5 }],
      transform(star, { time }) {
        times.push(time);
        return { y: star.y + time };
      },
    }))
  );
  assert.equal(e.frames.size, 1);
  e.tick(0);
  e.tick(100);
  const last = (name) =>
    e.calls
      .filter(([op]) => op === name)
      .slice(-3)
      .map((call) => call.slice(1).map((v) => Math.round(v * 100) / 100));
  const positions = last('translate');
  assert.deepEqual(positions, [
    [149, 69.93],
    [160, 60],
    [152.5, 60],
  ]);
  assert.deepEqual(last('rotate'), [[0], [0.16], [0.31]]);
  assert.deepEqual(times.slice(-3), [0.1, 0.1, 0.1]);
  group.animate(false);
  assert.equal(e.frames.size, 0);
  group.updateLayer(1, { brightness: 0.5 });
  assert.deepEqual(last('translate'), positions);
  group.animate(true);
  e.tick(10000);
  assert.deepEqual(last('translate'), positions);
  e.tick(10100);
  assert.deepEqual(times.slice(-3), [0.2, 0.2, 0.2]);
  group.dispose();
  assert.equal(e.frames.size, 0);
});

test('per-star stretch overrides the layer streak and can stay centred', () => {
  const e = environment();
  const group = mountGroup(e.canvas, [
    {
      speed: 400,
      streak: 1,
      layout: () =>
        [0, 1].map((depth) => ({
          x: depth ? 0.75 : 0.25,
          y: 0.5,
          scale: 1,
          depth,
          rotation: 90,
        })),
      createSprites: () => [{ image: 'dot', size: 10 }],
    },
  ]);
  const rectangles = () =>
    e.calls
      .filter(([op]) => op === 'drawImage')
      .slice(-2)
      .map((call) => call.slice(2));
  const legacy = [-5, -5, 20, 10];
  assert.deepEqual(rectangles(), [legacy, legacy]);
  group.updateLayer(0, {
    transform: ({ depth }) => ({ stretch: 1 + depth, centerStretch: true }),
  });
  e.tick(0);
  assert.deepEqual(rectangles(), [
    [-5, -5, 10, 10],
    [-10, -5, 20, 10],
  ]);
  group.updateLayer(0, { transform: () => ({ scale: 2, stretch: 1.5 }) });
  e.tick(100);
  assert.deepEqual(rectangles()[0], [-10, -10, 30, 20]);
  group.updateLayer(0, { transform: undefined });
  e.tick(200);
  assert.deepEqual(rectangles(), [legacy, legacy]);
  group.dispose();
});
