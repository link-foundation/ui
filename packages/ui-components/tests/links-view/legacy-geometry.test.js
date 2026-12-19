import { createHash } from 'node:crypto';
import { count, codeAt, decode } from '../../src/links-view/configurations.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createNetworkEditorProvider } from '../../src/links-view/network-editor/provider.js';
import {
  fromParams,
  toParams,
  toOptions,
  fromOptions,
  optionAvailable,
  networkOptionSchema,
} from '../../src/links-view/network-editor/options.js';
import {
  doubletGeometry,
  doubletOptionAvailability,
  doubletToSvg,
} from '../../src/links-view/doublet.js';

const provider = createNetworkEditorProvider({ Worker: undefined });
function bookmark(code, query = '') {
  const items = decode(code);
  const options = fromParams(`code=${code}&${query}`, { legacy: true });
  return { items, options: toOptions(fromParams(toParams(options))) };
}
const preview = (input) => provider.geometry({ input });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

it('places 2211 horizontally before rotation and preserves modern layout', () => {
  const input = bookmark('2211');
  const frame = preview(input);
  frame.curves.forEach(({ middle }, i) => {
    near(middle.x, 20 + 60 * i);
    near(middle.y, 50);
  });
  assert.equal(frame.transform[0], 60);
  for (const options of ['', bookmark('2211', 'rotation=90').options]) {
    assert.deepEqual(
      preview({ ...input, options }).curves.map((c) => c.middle.y),
      [20, 80]
    );
  }
});
it('rotates each fixed loop handle independently around the middle', () => {
  const handles = (q) => preview(bookmark('11', q)).layoutCurves[0].path;
  const base = handles('');
  const left = handles('sourceAngle=90'),
    right = handles('targetAngle=90');
  assert.deepEqual(left[1], base[1]);
  assert.deepEqual(right[0], base[0]);
  near(left[0].c1.x, 1.25 * Math.cos((195 * Math.PI) / 180));
  near(right[1].c2.y, 1.25 * Math.sin((15 * Math.PI) / 180));
  assert.deepEqual(handles('angles=mirror&targetAngle=90'), base);
  for (const [code, expected] of [
    ['11', [true, true]],
    ['01', [false, true]],
    ['10', [true, false]],
    ['00', [false, false]],
  ]) {
    const { items, options } = bookmark(code);
    const available = doubletOptionAvailability(
      items,
      'geometryProfile legacy'
    );
    for (const [i, key] of ['sourceAngle', 'targetAngle'].entries()) {
      assert.equal(available[key], expected[i]);
      assert.equal(
        optionAvailable(
          networkOptionSchema.find((f) => f.key === key),
          items,
          fromOptions(options)
        ),
        expected[i]
      );
    }
  }
});
it('fits free ends without reference gaps and rotates their endpoints with turns', () => {
  const curve = preview(bookmark('00')).curves[0];
  near(curve.path[0].p0.x, 9);
  near(curve.visible[0].p0.x, 9);
  near(curve.path[1].p3.x, 91);
  const turned = preview(bookmark('00', 'turns=90+0')).layoutCurves[0];
  near(turned.path[0].p0.y, -0.9);
});
it('keeps gallery and URL geometry through glyph sizing, solve and SVG export', async () => {
  for (const code of [
    '00',
    '11',
    '0120',
    '0201',
    '2211',
    '233112',
    '23413412',
  ]) {
    const input = bookmark(code, 'palette=print&solveRange=5&passes=1');
    const frame = preview(input);
    assert.equal(frame.options.geometryProfile, 'legacy');
    const svg = provider.svg({ frame });
    assert.equal(
      doubletToSvg(frame, { width: 96, height: 96 }),
      svg.replace('width="2048" height="2048"', 'width="96" height="96"')
    );
    const solved = await provider.solve({ input, frame });
    const restored = preview({ ...input, options: solved.options });
    assert.equal(restored.options.geometryProfile, 'legacy');
    assert.deepEqual(restored.curves, solved.frame.curves);
    assert.equal(provider.svg({ frame: restored }), provider.svg(solved));
  }
});

// konard/konard.github.io experiments/issue-21-baseline.mjs samples every
// 1–3 link code and 512 evenly spaced 4-link codes. Hash the published
// glyphCurves segments at four decimals to ignore SVG markup and roundoff.
it('matches published gallery cubics across all 4693 baseline networks', () => {
  const expected = [
    '223d8deeca31585d0be783228108c7bc8d40098c26fc92cc01a5045069397430',
    '9349bd1af373a214bf65eed1a456dc71efed021af9b4fbc995f4074c1ca49d8b',
    '2f178cb124f01fbf5af3411dec8e2ebf9db1cf2a40171f0087f1ed88fde56c59',
    '5a736de3b9dbb7f9a0933a189d3c5269fe959873722558d4d44da18cf0f498b7',
  ];
  const options = `geometryProfile legacy
bendMode rotate
bulge 20
tension 0.38
angles mirror
gaps 0.07 0.07 0 0`;
  for (const n of [1, 2, 3, 4]) {
    const total = Number(count(n)),
      size = n === 4 ? 512 : total;
    const hash = createHash('sha256');
    for (let i = 0; i < size; i++) {
      const code = codeAt(n, Math.floor((i * (total - 1)) / (size - 1)));
      const { curves } = doubletGeometry(decode(code), options);
      const points = curves.flatMap((c) =>
        c.path.flatMap(({ p0, c1, c2, p3 }) => [p0, c1, c2, p3])
      );
      hash.update(
        JSON.stringify(
          points.flatMap(({ x, y }) => [
            Math.round(x * 1e4 + 1e-6),
            Math.round(y * 1e4 + 1e-6),
          ])
        )
      );
    }
    assert.equal(hash.digest('hex'), expected[n - 1]);
  }
});

it('keeps opposite square tangents aligned when rotated through a projection tie', () => {
  const { curves } = preview(bookmark('33001100', 'rotation=5'));
  for (const i of [0, 2]) {
    near(curves[i].direction.x, Math.cos((-40 * Math.PI) / 180));
    near(curves[i].direction.y, Math.sin((-40 * Math.PI) / 180));
  }
});

// Unpainted glyphCurves from konard/konard.github.io@793dff9 with the
// editor defaults. Compare every fitted control point to six decimals.
for (const [code, query, expected] of [
  [
    '0011',
    'tension=0',
    'dc894d345b5346e8b449f3d3cc228068545479a7bf7975a64492421b54bf5462',
  ],
  [
    '0011',
    'layoutAspect=0.45',
    '965702707528d431c884e4a72f0fc23a8e2e7a4b75ed56f9439e113c3522f708',
  ],
  [
    '14441121',
    'rotation=77',
    'ed2a613eca961cf3ce975f855cbeb05f72ddcecbb70aa8f1b4bafbf69ead8e96',
  ],
  [
    '0001',
    'bulge=180',
    '2e674caea934143c2ca8b6414c417f09418e51d6820eaca4ddc378a65623099c',
  ],
  [
    '0001',
    'bulge=0.0001',
    '196151d3b550095645bfbb89d7939dd5c4359b4b7b96e6d02f5e88f73e9d6df9',
  ],
  [
    '000001',
    'rotation=77&sourceAngle=20&targetAngle=45',
    'b17d65832bbdb3ac1ba74d2681060347e02203207c898a636e9193020fa8995d',
  ],
  [
    '0201',
    'tension=0&turns=0+1',
    'd393a32765bf2b3c4a171f5762a0d79ccb9e665fd0129f30afdcdb8f2de0ab4f',
  ],
  [
    '0201',
    '',
    '6c8dbfe3e23e1b38794db0b528716a3f8abc401d3439198aa6752054c2bcf60c',
  ],
  [
    '0201',
    'turns=0+1,0+1',
    '2af0b5a6d315dd23a415e8ad96f583bacaba804fec261e3af85f0c02f52f7eaf',
  ],
  [
    '0201',
    'turns=0+-45,0+-45',
    '8ca4c5a8a9815df06d233b41a043d8fc64af45090c4d3f809a6218b625db5f94',
  ],
  [
    '0012',
    'rotation=77',
    '8f947c5b54b3064db648ef47c56cf5e7006dc3662479e60bc0b46eef7924bd68',
  ],
  [
    '0021',
    'spread=0.982',
    '6662e1b039d07e0551d50fee5f466a265832e451abe04bdbcd1482a76d407449',
  ],
  [
    '000002456333',
    'placement=circle',
    'df5e7168b52e7e51e1c99f939021ed9cf5ea59fab3b47c36980403e7b94b1d0f',
  ],
  [
    '1122334455',
    '',
    '1749fe3c4b88130c2248e94605bb9840bb05ba7d236c36f96af8fe03f6efab9c',
  ],
  [
    '1122334455',
    'placement=square',
    '97aa8cf1256fb17319a1a29a80b7aec0dbbf492276f13b8079a8b3e5aa4e7cac',
  ],
  [
    '00',
    'padding=6.11&bulge=0.5',
    'eebf5325bdf60185e6272067f9c9dd45dbc0e39a78b69306dd696ddf1ba77bd1',
  ],
]) {
  it(`matches historical control points for ${code} ${query}`, () => {
    const { curves } = preview(bookmark(code, query));
    const points = curves.flatMap((c) =>
      c.path.flatMap(({ p0, c1, c2, p3 }) => [p0, c1, c2, p3])
    );
    const values = points.flatMap(({ x, y }) => [
      Math.round(x * 1e6),
      Math.round(y * 1e6),
    ]);
    assert.equal(
      createHash('sha256').update(JSON.stringify(values)).digest('hex'),
      expected
    );
  });
}
it('keeps fractional legacy inputs through persisted editor state', () => {
  const { options } = preview(bookmark('00', 'padding=6.11&bulge=0.5'));
  assert.equal(options.padding, 6.11);
  assert.equal(options.bulge, 0.5);
  assert.equal(fromParams('padding=6.11').padding, 6);
});
it('uses host positions and outward axes in previews and solver frames', async () => {
  const custom = createNetworkEditorProvider({
    Worker: undefined,
    placeLinks: () => [
      { at: [2, 3], out: [1, 0] },
      { at: [2, 3], out: [0, -1] },
    ],
  });
  for (const layout of ['hex', 'dice', 'cards', 'force']) {
    const input = bookmark('0000', `placement=${layout}&passes=1&solveRange=1`);
    const frame = custom.geometry({ input });
    near(frame.places.get(1).x, 2);
    near(frame.layoutCurves[0].direction.y, 1);
    near(frame.layoutCurves[1].direction.x, 1);
    const result = await custom.solve({ input, frame });
    assert.deepEqual(
      result.frame.curves,
      custom.geometry({ input: { ...input, options: result.options } }).curves
    );
    near(result.frame.places.get(2).y, 3);
  }
});

it('adds the overlap bend even when only one target has been edited', () => {
  const { layoutCurves } = preview(bookmark('0201', 'turns=0+1'));
  near(layoutCurves[0].path[1].c2.y, -0.4 * Math.sin((46 * Math.PI) / 180));
  near(layoutCurves[1].path[1].c2.y, 0.4 * Math.sin(Math.PI / 4));
});

it('retains endpoint directions through manual and overlap turns at zero tension', () => {
  const frame = preview(bookmark('0201', 'tension=0&turns=0+1'));
  for (const [i, degrees] of [46, 225].entries()) {
    const curve = frame.curves[i];
    const dir = curve.endDirections[1];
    near(dir.x, Math.cos((degrees * Math.PI) / 180));
    near(dir.y, Math.sin((degrees * Math.PI) / 180));
    assert.deepEqual(frame.layoutCurves[i].endDirections, curve.endDirections);
    assert.deepEqual(curve.markers[1].direction, dir);
  }
  assert.equal(
    preview({ items: decode('0201') }).curves[0].endDirections,
    undefined
  );
});

it('uses the host outward projection for a lens even inside the gallery tie tolerance', () => {
  const host = createNetworkEditorProvider({
    placeLinks: () => [
      { at: [0, 0], out: [-1, 0] },
      { at: [1, 0], out: [1, 1e-14] },
    ],
  });
  const { curves } = host.geometry({ input: bookmark('0011', 'tension=0') });
  const lens = curves[1];
  near(lens.direction.y, 1);
  near(lens.endDirections[0].y, -0.5);
  near(lens.endDirections[1].y, -0.5);
  assert.ok(lens.path[0].p0.y < lens.path[1].p3.y);
});

// Capture the host's 77° axes and radii from experiments/issue-332/preview.mjs
// on Node. Recomputing them with Bun on Windows or macOS flips the projection
// even for grid, so every runtime must receive the same input doubles.
for (const { code, order, radius, axes, link, expected } of [
  {
    code: '21442431',
    order: null,
    radius: 0.7071067811865476,
    axes: [
      [0.5299192642332051, -0.8480480961564258],
      [0.848048096156426, 0.529919264233205],
      [-0.5299192642332048, 0.8480480961564261],
      [-0.8480480961564261, -0.5299192642332048],
    ],
    link: 2,
    expected: [0.5299192642, -0.8480480962],
  },
  {
    code: '023002556206',
    order: [2, 1, 4, 3, 6, 5],
    radius: 1.0000000000000002,
    axes: [
      [0.9743700647852352, -0.22495105434386486],
      [0.6819983600624985, 0.7313537016191705],
      [-0.29237170472273666, 0.9563047559630355],
      [-0.9743700647852351, 0.2249510543438652],
      [-0.6819983600624989, -0.7313537016191701],
      [0.2923717047227367, -0.9563047559630354],
    ],
    link: 4,
    expected: [0.956304756, 0.2923717047],
  },
]) {
  const items = decode(code);
  const host = createNetworkEditorProvider({
    placeLinks: () =>
      items.map((_, i) => {
        const out = axes[order ? order.indexOf(i + 1) : i];
        return { at: out.map((v) => v * radius), out };
      }),
  });
  for (const layout of ['auto', 'circle', 'grid']) {
    it(`preserves the host lens and minimum legacy frame for ${code} with ${layout}`, () => {
      for (const frame of [null, [1e-9, 48, 52]]) {
        const options = toOptions({
          geometryProfile: 'legacy',
          layout,
          order,
          frame,
          bulge: 42,
          rotation: 77,
          angles: 'mirror',
          bendMode: 'rotate',
        });
        const result = host.geometry({ input: { items, options } });
        const { direction } = result.curves[link - 1];
        near(direction.x, expected[0]);
        near(direction.y, expected[1]);
        if (frame) {
          assert.deepEqual(result.transform, frame);
        }
      }
    });
  }
}

it('accepts the minimum only for legacy frames, independent of field order', () => {
  const items = decode('0011');
  const frame = 'frame 1e-9 48 52';
  assert.deepEqual(
    doubletGeometry(items, `${frame}\ngeometryProfile legacy`).transform,
    [1e-9, 48, 52]
  );
  assert.throws(() => doubletGeometry(items, frame), RangeError);
  assert.throws(
    () => doubletGeometry(items, 'geometryProfile legacy\nframe 9e-10 48 52'),
    RangeError
  );
  assert.equal(fromOptions(toOptions({ frame: [1e-9, 48, 52] })).frame, null);
});
